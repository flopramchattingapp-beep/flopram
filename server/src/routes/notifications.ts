import { Router, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate, AuthRequest } from "../middleware/auth";
import { TX_EVENT_LIMITS, toPublicTxEvent } from "../lib/transactionEvents";

const router = Router();
const prisma: any = new PrismaClient();

/**
 * Transaction notifications — read side (Stage 18). Strictly the
 * current user's own events: no recipient parameter exists anywhere
 * here, so cross-user reads are structurally impossible. Bounded takes,
 * allowlisted DTOs, flat 404s. The database is authoritative; sockets
 * (emitted at record time) are additive only — reconnect recovery is
 * always this GET.
 */

router.get("/", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const rawLimit = Array.isArray(req.query.limit) ? req.query.limit[0] : req.query.limit;
    const parsed = typeof rawLimit === "string" ? parseInt(rawLimit, 10) : NaN;
    const take = Number.isFinite(parsed)
      ? Math.max(1, Math.min(TX_EVENT_LIMITS.listMax, Math.floor(parsed as number)))
      : TX_EVENT_LIMITS.listTake;
    const rows = await prisma.transactionEvent.findMany({
      where: { recipientId: req.userId! },
      orderBy: { createdAt: "desc" },
      take,
    });
    return res.json(rows.map(toPublicTxEvent));
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.get("/unread-count", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const count = await prisma.transactionEvent.count({
      where: { recipientId: req.userId!, read: false },
    });
    return res.json({ unread: count });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.patch("/:id/read", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const id = typeof req.params.id === "string" ? req.params.id.trim() : "";
    if (!id) return res.status(404).json({ error: "Not found" });
    // Owner-scoped read first: strangers get a flat 404 that reveals
    // nothing about the row's existence (no enumeration oracle).
    const row = await prisma.transactionEvent.findFirst({
      where: { id, recipientId: req.userId! },
    });
    if (!row) return res.status(404).json({ error: "Not found" });
    // Idempotent: setting read=true twice is a no-op, never an error.
    const updated = await prisma.transactionEvent.update({
      where: { id },
      data: { read: true },
    });
    return res.json(toPublicTxEvent(updated));
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
