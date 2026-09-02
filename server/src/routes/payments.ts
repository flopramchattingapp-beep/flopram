import { Response } from "express";`nimport { Router, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate } from "../middleware/auth";
import { AuthRequest } from "../types/express";

const router = Router();
const prisma = new PrismaClient();

router.get("/", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const payments = await prisma.payment.findMany({
      where: {
        OR: [
          { fromUserId: req.userId },
          { toUserId: req.userId },
        ],
      },
      include: {
        fromUser: { select: { id: true, username: true, avatar: true } },
        toUser: { select: { id: true, username: true, avatar: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return res.json(payments);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/balance", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const sent = await prisma.payment.aggregate({
      where: { fromUserId: req.userId, status: "completed" },
      _sum: { amount: true },
    });
    const received = await prisma.payment.aggregate({
      where: { toUserId: req.userId, status: "completed" },
      _sum: { amount: true },
    });

    const totalSent = sent._sum.amount || 0;
    const totalReceived = received._sum.amount || 0;

    return res.json({
      balance: totalReceived - totalSent,
      totalSent,
      totalReceived,
    });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/tip", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { recipientId, amount, note } = req.body;
    const parsed = parseFloat(amount);
    if (!parsed || parsed <= 0) return res.status(400).json({ error: "Invalid tip amount" });
    if (parsed > 500) return res.status(400).json({ error: "Maximum single tip is $500" });
    if (recipientId === req.userId) return res.status(400).json({ error: "Cannot tip yourself" });
    const recipient = await prisma.user.findUnique({ where: { id: recipientId } });
    if (!recipient) return res.status(404).json({ error: "Recipient not found" });

    const bank = await prisma.user.findUnique({ where: { email: "bank@flopram.local" } });

    const debit = await prisma.payment.create({
      data: { fromUserId: req.userId!, toUserId: bank?.id || recipientId, amount: parsed, status: "completed", note: `tip_out|Tip to @${recipient.username}${note ? ": " + String(note).slice(0, 80) : ""}` },
    });
    const credit = await prisma.payment.create({
      data: { fromUserId: bank?.id || req.userId!, toUserId: recipientId, amount: parsed, status: "completed", note: `tip_in|Tip received${note ? ": " + String(note).slice(0, 80) : ""}` },
    });
    return res.status(201).json({ success: true, debitId: debit.id, creditId: credit.id, amount: parsed });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/deposit", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { amount } = req.body;
    const parsed = parseFloat(amount);
    if (!parsed || parsed <= 0) {
      return res.status(400).json({ error: "Invalid deposit amount" });
    }
    if (parsed > 10000) {
      return res.status(400).json({ error: "Maximum single deposit is $10,000" });
    }

    let bank = await prisma.user.findUnique({ where: { email: "bank@flopram.local" } });
    if (!bank) {
      bank = await prisma.user.create({
        data: { username: "flopram-bank", email: "bank@flopram.local", password: "not-a-real-login" },
      });
    }

    const payment = await prisma.payment.create({
      data: {
        fromUserId: bank.id,
        toUserId: req.userId!,
        amount: Math.round(parsed * 100) / 100,
        currency: "USD",
        note: "Top-up deposit",
        status: "completed",
      },
      include: {
        fromUser: { select: { id: true, username: true, avatar: true } },
        toUser: { select: { id: true, username: true, avatar: true } },
      },
    });

    return res.status(201).json(payment);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { toUserId, amount, currency, note } = req.body;

    if (!toUserId || !amount || amount <= 0) {
      return res.status(400).json({ error: "Invalid payment data" });
    }

    if (toUserId === req.userId) {
      return res.status(400).json({ error: "Cannot pay yourself" });
    }

    const recipient = await prisma.user.findUnique({ where: { id: toUserId } });
    if (!recipient) {
      return res.status(404).json({ error: "Recipient not found" });
    }

    const parsedAmount = parseFloat(amount);

    const sentAgg = await prisma.payment.aggregate({
      where: { fromUserId: req.userId, status: "completed" },
      _sum: { amount: true },
    });
    const receivedAgg = await prisma.payment.aggregate({
      where: { toUserId: req.userId, status: "completed" },
      _sum: { amount: true },
    });
    const balance = (receivedAgg._sum.amount || 0) - (sentAgg._sum.amount || 0);
    if (parsedAmount > balance) {
      return res.status(400).json({ error: "Insufficient balance" });
    }

    const payment = await prisma.payment.create({
      data: {
        fromUserId: req.userId!,
        toUserId,
        amount: parseFloat(amount),
        currency: currency || "USD",
        note: note || null,
        status: "completed",
      },
      include: {
        fromUser: { select: { id: true, username: true, avatar: true } },
        toUser: { select: { id: true, username: true, avatar: true } },
      },
    });

    const systemMessage = await prisma.message.create({
      data: {
        text: JSON.stringify({
          type: "payment",
          amount: payment.amount,
          currency: payment.currency,
          note: payment.note,
          paymentId: payment.id,
        }),
        type: "text",
        senderId: req.userId!,
        chatId: req.body.chatId || "",
      },
    });

    return res.status(201).json({ payment, message: systemMessage });
  } catch (err: any) {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const payment = await prisma.payment.findFirst({
      where: {
        id: req.params.id,
        OR: [
          { fromUserId: req.userId },
          { toUserId: req.userId },
        ],
      },
      include: {
        fromUser: { select: { id: true, username: true, avatar: true } },
        toUser: { select: { id: true, username: true, avatar: true } },
      },
    });

    if (!payment) return res.status(404).json({ error: "Payment not found" });
    return res.json(payment);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/:id/refund", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const payment = await prisma.payment.findFirst({
      where: {
        id: req.params.id,
        toUserId: req.userId,
        status: "completed",
      },
    });

    if (!payment) return res.status(404).json({ error: "Payment not found" });

    const refunded = await prisma.payment.update({
      where: { id: payment.id },
      data: { status: "refunded" },
      include: {
        fromUser: { select: { id: true, username: true, avatar: true } },
        toUser: { select: { id: true, username: true, avatar: true } },
      },
    });

    return res.json(refunded);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

export default router;

