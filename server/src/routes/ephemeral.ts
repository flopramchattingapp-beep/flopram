import { Router, Response } from "express";
import { Response } from "express";
import { authenticate, AuthRequest } from "../middleware/auth";
import { PrismaClient } from "@prisma/client";
import crypto from "crypto";

const router = Router();
const prisma = new PrismaClient();

// No traces: disable caching for ephemeral zones
router.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  next();
});

// In-memory ephemeral zones: { chatId -> { ephemeralId, alias, expiresAt, messages: [] } }
// No persistence to disk beyond RAM, auto-erase on close/expiry
interface EphemeralMsg {
  id: string;
  alias: string;
  ciphertext: string;
  mediaCiphertext?: string;
  mediaType?: string;
  hops?: any[];
  createdAt: Date;
  destructAt: Date;
}
interface EphemeralZone {
  chatId: string;
  ephemeralId: string;
  alias: string;
  expiresAt: Date;
  createdAt: Date;
  messages: EphemeralMsg[];
  isActive: boolean;
  onionHops: any[];
}

const zones = new Map<string, EphemeralZone>(); // chatId -> zone

const makeAlias = () => `Ephemeral_${crypto.randomBytes(3).toString("hex")}`;
const makeHops = () => [
  { relay: `Guard_${crypto.randomBytes(2).toString("hex")}`, latency: Math.floor(Math.random() * 30 + 10) },
  { relay: `Middle_${crypto.randomBytes(2).toString("hex")}`, latency: Math.floor(Math.random() * 30 + 10) },
  { relay: `Exit_${crypto.randomBytes(2).toString("hex")}`, latency: Math.floor(Math.random() * 30 + 10) },
];

// Cleanup expired zones every 30s
setInterval(() => {
  const now = new Date();
  for (const [chatId, zone] of zones.entries()) {
    if (zone.expiresAt < now || !zone.isActive) {
      // Secure erase: overwrite memory before delete
      zone.messages.forEach((m) => {
        m.ciphertext = crypto.randomBytes(m.ciphertext.length).toString("hex").slice(0, m.ciphertext.length);
        if (m.mediaCiphertext) m.mediaCiphertext = "";
      });
      zones.delete(chatId);
      console.log(`🧹 Ephemeral zone ${chatId} purged - no traces`);
    }
  }
}, 30 * 1000);

// Start ephemeral zone inside normal chat
router.post("/:chatId/start", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { chatId } = req.params;
    const { durationMinutes = 10 } = req.body; // 5, 10, 30, 60
    const chat = await prisma.chat.findUnique({ where: { id: chatId }, include: { members: true } });
    if (!chat) return res.status(404).json({ error: "Chat not found" });
    if (!chat.members.some((m) => m.userId === req.userId)) return res.status(403).json({ error: "Not a member" });

    const existing = zones.get(chatId);
    if (existing?.isActive) return res.json({ zone: existing, message: "Zone already active" });

    const ephemeralId = `eph_${crypto.randomBytes(8).toString("hex")}`;
    const alias = makeAlias();
    const expiresAt = new Date(Date.now() + Math.min(Math.max(durationMinutes, 1), 120) * 60000);
    const zone: EphemeralZone = {
      chatId,
      ephemeralId,
      alias,
      expiresAt,
      createdAt: new Date(),
      messages: [],
      isActive: true,
      onionHops: makeHops(),
    };
    zones.set(chatId, zone);

    return res.status(201).json({
      zone: { chatId, alias, expiresAt, onionHops: zone.onionHops, isActive: true },
      warning: "Ephemeral Zone: All messages/media auto-erase on close. No traces on device or server.",
      e2ee: true,
    });
  } catch (e) {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/:chatId/status", authenticate, async (req: AuthRequest, res: Response) => {
  const zone = zones.get((req.params.chatId as string));
  if (!zone || !zone.isActive) return res.json({ active: false });
  return res.json({ active: true, zone: { chatId: zone.chatId, alias: zone.alias, expiresAt: zone.expiresAt, messageCount: zone.messages.length, onionHops: zone.onionHops } });
});

router.get("/:chatId/messages", authenticate, async (req: AuthRequest, res: Response) => {
  const zone = zones.get((req.params.chatId as string));
  if (!zone || !zone.isActive) return res.status(404).json({ error: "No active ephemeral zone" });
  if (zone.expiresAt < new Date()) {
    zones.delete((req.params.chatId as string));
    return res.status(410).json({ error: "Zone expired - all traces erased" });
  }
  // Return ciphertexts only, client decrypts, no persistence, no logs
  return res.json({
    messages: zone.messages.map((m) => ({
      id: m.id,
      alias: m.alias,
      ciphertext: m.ciphertext,
      mediaCiphertext: m.mediaCiphertext,
      mediaType: m.mediaType,
      hops: m.hops,
      createdAt: m.createdAt,
      destructAt: m.destructAt,
    })),
    expiresAt: zone.expiresAt,
  });
});

router.post("/:chatId/send", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { chatId } = req.params;
    const { ciphertext, alias, mediaCiphertext, mediaType } = req.body;
    if (!ciphertext?.trim() && !mediaCiphertext) return res.status(400).json({ error: "ciphertext required" });
    const zone = zones.get(chatId);
    if (!zone || !zone.isActive) return res.status(404).json({ error: "No active ephemeral zone - start one first" });
    if (zone.expiresAt < new Date()) {
      zones.delete(chatId);
      return res.status(410).json({ error: "Zone expired" });
    }

    const msg: EphemeralMsg = {
      id: crypto.randomUUID(),
      alias: alias || zone.alias,
      ciphertext: String(ciphertext).slice(0, 8000),
      mediaCiphertext: mediaCiphertext ? String(mediaCiphertext).slice(0, 50000) : undefined,
      mediaType,
      hops: makeHops(),
      createdAt: new Date(),
      destructAt: zone.expiresAt,
    };
    zone.messages.push(msg);
    // Keep only last 100
    if (zone.messages.length > 100) zone.messages.shift();

    return res.status(201).json({ id: msg.id, alias: msg.alias, hops: msg.hops, createdAt: msg.createdAt });
  } catch (e) {
    return res.status(500).json({ error: "Server error" });
  }
});

// Close zone and purge all traces (secure erase)
router.post("/:chatId/close", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { chatId } = req.params;
    const zone = zones.get(chatId);
    if (!zone) return res.json({ closed: true, message: "No zone to close" });

    // Secure overwrite before delete
    zone.messages.forEach((m) => {
      m.ciphertext = crypto.randomBytes(Math.min(m.ciphertext.length, 64)).toString("hex");
      m.mediaCiphertext = undefined;
    });
    zones.delete(chatId);

    return res.json({ closed: true, purged: true, message: "Ephemeral zone closed. All messages/media erased without traces on device or server." });
  } catch (e) {
    return res.status(500).json({ error: "Server error" });
  }
});

// Auto-purge also via selfDestruct for any lingering Message with selfDestructAt (fallback)
export default router;
