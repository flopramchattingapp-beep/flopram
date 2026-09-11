import { Router, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authLimiter } from "../middleware/rateLimit";
import { throttlePin, clearPinAttempts } from "../middleware/bruteForce";
import crypto from "crypto";
import { authenticate, generateCompanionToken } from "../middleware/auth";
import { AuthRequest } from "../types/express";

const router = Router();
const prisma = new PrismaClient();

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const TICKET_TTL_MS = 5 * 60 * 1000;

function makeCode(): string {
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  }
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

function normalizeCode(raw: unknown): string {
  return String(raw || "").toUpperCase().replace(/[^A-Z2-9]/g, "");
}

function hashCode(normalized: string): string {
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

function publicDevice(session: { id: string; device: string; browser: string | null; lastActive: Date; createdAt: Date }) {
  return {
    id: session.id,
    name: session.browser || "Linked device",
    type: session.device,
    lastSeenAt: session.lastActive,
    createdAt: session.createdAt,
    isCurrent: false,
  };
}

// Companion (logged out) asks for a pairing ticket shown as QR + code.
router.post("/pair/request", authLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const { deviceName, platform } = req.body as { deviceName?: string; platform?: string };
    await prisma.pairingTicket.deleteMany({ where: { expiresAt: { lt: new Date() } } }).catch(() => {});

    let ticket = null;
    let code = "";
    for (let attempt = 0; attempt < 3 && !ticket; attempt++) {
      code = makeCode();
      try {
        ticket = await prisma.pairingTicket.create({
          data: {
            codeHash: hashCode(normalizeCode(code)),
            deviceName: String(deviceName || "Linked device").slice(0, 60),
            platform: String(platform || "web").slice(0, 20),
            expiresAt: new Date(Date.now() + TICKET_TTL_MS),
          },
        });
      } catch {
        ticket = null;
      }
    }
    if (!ticket) return res.status(500).json({ error: "Could not create pairing ticket" });

    return res.status(201).json({
      ticketId: ticket.id,
      code,
      qrPayload: JSON.stringify({ v: 1, app: "flopram", ticket: ticket.id, code }),
      expiresAt: ticket.expiresAt,
    });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

// Companion polls for approval. Requires the code, not just the ticket id.
router.get("/pair/status", authLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const ticketId = String(req.query.ticket || "");
    const code = normalizeCode(req.query.code);
    if (!ticketId || code.length !== 8) return res.status(400).json({ error: "ticket and code required" });

    const ticket = await prisma.pairingTicket.findUnique({ where: { id: ticketId } });
    if (!ticket || ticket.codeHash !== hashCode(code)) {
      return res.status(404).json({ error: "Ticket not found" });
    }
    if (ticket.expiresAt < new Date()) {
      await prisma.pairingTicket.delete({ where: { id: ticket.id } }).catch(() => {});
      return res.status(410).json({ status: "expired" });
    }
    if (ticket.status === "approved") {
      // Single-use: hand over the credential once, then consume.
      const session = ticket.deviceId
        ? await prisma.deviceSession.findUnique({ where: { id: ticket.deviceId } })
        : null;
      if (!session) {
        await prisma.pairingTicket.delete({ where: { id: ticket.id } }).catch(() => {});
        return res.status(410).json({ status: "expired" });
      }
      const owner = await prisma.user.findUnique({
        where: { id: session.userId },
        select: { id: true, username: true, email: true, avatar: true },
      });
      if (!owner) return res.status(410).json({ status: "expired" });
      const token = generateCompanionToken(owner.id, session.id);
      await prisma.pairingTicket.update({
        where: { id: ticket.id },
        data: { status: "consumed" },
      }).catch(() => {});
      return res.json({ status: "approved", token, device: publicDevice(session), user: owner });
    }
    if (ticket.status === "denied") return res.json({ status: "denied" });
    if (ticket.status === "consumed") return res.json({ status: "consumed" });
    return res.json({ status: "pending" });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

// Primary (logged in) approves a ticket by code. Issues the companion credential.
router.post("/pair/approve", authenticate, authLimiter, throttlePin((req) => `pair:${normalizeCode((req.body as any)?.code) || "blank"}`), async (req: AuthRequest, res: Response) => {
  try {
    const code = normalizeCode((req.body as any)?.code);
    if (code.length !== 8) return res.status(400).json({ error: "Enter the 8-character code" });

    const ticket = await prisma.pairingTicket.findUnique({
      where: { codeHash: hashCode(code) },
    });
    if (!ticket || ticket.status !== "pending") {
      return res.status(404).json({ error: "Code not found or already used" });
    }
    if (ticket.expiresAt < new Date()) {
      await prisma.pairingTicket.delete({ where: { id: ticket.id } }).catch(() => {});
      return res.status(410).json({ error: "Code expired — ask for a new one" });
    }

    const session = await prisma.deviceSession.create({
      data: {
        userId: req.userId!,
        device: ticket.platform,
        browser: ticket.deviceName,
        ip: (req as any).ip,
      },
    });
    await prisma.pairingTicket.update({
      where: { id: ticket.id },
      data: { status: "approved", approvedById: req.userId!, deviceId: session.id },
    });
    clearPinAttempts(`pair:${code}`);

    return res.json({ device: publicDevice(session) });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

// Primary rejects a ticket by code.
router.post("/pair/deny", authenticate, authLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const code = normalizeCode((req.body as any)?.code);
    if (code.length !== 8) return res.status(400).json({ error: "Enter the 8-character code" });
    const ticket = await prisma.pairingTicket.findUnique({
      where: { codeHash: hashCode(code) },
    });
    if (!ticket || ticket.status !== "pending") {
      return res.status(404).json({ error: "Code not found or already used" });
    }
    await prisma.pairingTicket.update({
      where: { id: ticket.id },
      data: { status: "denied", approvedById: req.userId! },
    });
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

export default router;
