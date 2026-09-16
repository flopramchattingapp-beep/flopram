import { Router, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate, AuthRequest } from "../middleware/auth";
import { attachBusinessContext } from "./chats";
import {
  ORDER_CONTEXT_SELECT,
  BOOKING_CONTEXT_SELECT,
  resolveCounterparty,
  toOrderContext,
  toBookingContext,
  cleanTransactionId,
  type TransactionKind,
} from "../lib/transactionContext";

const router = Router();
const prisma: any = new PrismaClient();

const chatInclude = {
  members: {
    include: {
      user: { select: { id: true, username: true, avatar: true, online: true, lastSeen: true, isAdmin: true, isBanned: true } },
    },
  },
  messages: {
    orderBy: { createdAt: "desc" as const },
    take: 1,
    include: {
      sender: { select: { id: true, username: true } },
    },
  },
} as const;

/**
 * Resolve the existing strict 1:1 DM between two users, or create it.
 * Same semantics as POST /api/chats (which keeps its own inline
 * version; this route must not alter that flow): existing DM wins, so
 * opening context never duplicates conversations.
 */
async function resolveOrCreateDM(meId: string, otherId: string) {
  const existing = await prisma.chat.findFirst({
    where: {
      isGroup: false,
      AND: [{ members: { some: { userId: meId } } }, { members: { some: { userId: otherId } } }],
    },
    include: chatInclude,
  });
  const format = (chat: any) => ({
    ...chat,
    members: chat.members
      .filter((m: any) => !m.user.isAdmin)
      .map((m: any) => ({ ...m.user, role: m.role })),
  });
  if (existing) {
    const [withBusiness] = await attachBusinessContext([format(existing)], meId);
    return { chat: withBusiness, created: false };
  }
  const created = await prisma.chat.create({
    data: {
      isGroup: false,
      members: { create: [{ userId: meId }, { userId: otherId }] },
    },
    include: chatInclude,
  });
  const [withBusiness] = await attachBusinessContext([format(created)], meId);
  return { chat: withBusiness, created: true };
}

async function openTransactionContext(
  req: AuthRequest,
  res: Response,
  kind: TransactionKind,
  txId: string
) {
  const callerId = req.userId!;
  const id = cleanTransactionId(txId);
  if (!id) return res.status(404).json({ error: "Not found" });
  // Server-derived everything: the ONLY client input is the transaction
  // id, and every relationship below is re-derived from the database.
  const row =
    kind === "order"
      ? await prisma.order.findUnique({ where: { id }, select: ORDER_CONTEXT_SELECT })
      : await prisma.booking.findUnique({ where: { id }, select: BOOKING_CONTEXT_SELECT });
  if (!row) return res.status(404).json({ error: "Not found" });
  // Caller must be exactly one side of THIS transaction; the counterparty
  // is derived, never accepted. Strangers learn nothing (flat 404), and a
  // customer can never attach their order to someone else's DM.
  const counter = resolveCounterparty(row, callerId);
  if (!counter) return res.status(404).json({ error: "Not found" });
  const { chat, created } = await resolveOrCreateDM(callerId, counter.otherUserId);
  const context = kind === "order" ? toOrderContext(row) : toBookingContext(row);
  return res.status(created ? 201 : 200).json({ chat, context });
}

// ─── Order → chat context (customer AND business owner) ───

router.post("/order-context", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    return await openTransactionContext(req, res, "order", (req.body as any)?.orderId);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

// ─── Booking → chat context (customer AND business owner) ───

router.post("/booking-context", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    return await openTransactionContext(req, res, "booking", (req.body as any)?.bookingId);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

export default router;
