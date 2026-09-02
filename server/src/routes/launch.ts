import { Router, Request, Response } from "express";
import { Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate, AuthRequest } from "../middleware/auth";

const router = Router();
const prisma = new PrismaClient();

// ─── Chat Folders ───

router.get("/folders", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const folders = await prisma.chatFolder.findMany({
      where: { userId: req.userId! },
      include: { chats: true },
      orderBy: { order: "asc" },
    });
    return res.json(folders);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post("/folders", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { name, emoji, chatIds } = req.body;
    const folder = await prisma.chatFolder.create({
      data: {
        userId: req.userId!,
        name,
        emoji,
        chats: chatIds?.length ? { create: chatIds.map((c: string) => ({ chatId: c })) } : undefined,
      },
      include: { chats: true },
    });
    return res.json(folder);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.put("/folders/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { name, emoji, chatIds } = req.body;
    const folder = await prisma.chatFolder.findFirst({ where: { id: (id as string), userId: req.userId! } });
    if (!folder) return res.status(404).json({ error: "Folder not found" });
    await prisma.folderChat.deleteMany({ where: { folderId: (id as string) } });
    const updated = await prisma.chatFolder.update({
      where: { id: (id as string) },
      data: {
        name, emoji,
        chats: chatIds?.length ? { create: chatIds.map((c: string) => ({ chatId: c })) } : undefined,
      },
      include: { chats: true },
    });
    return res.json(updated);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.delete("/folders/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    await prisma.chatFolder.deleteMany({ where: { id: (id as string), userId: req.userId! } });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Saved Messages ───

router.get("/saved", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const saved = await prisma.savedMessage.findMany({
      where: { userId: req.userId! },
      include: { message: { include: { sender: { select: { id: true, username: true, avatar: true } } } } },
      orderBy: { createdAt: "desc" },
    });
    return res.json(saved);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post("/saved", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { messageId } = req.body;
    const existing = await prisma.savedMessage.findUnique({ where: { userId_messageId: { userId: req.userId!, messageId } } });
    if (existing) {
      await prisma.savedMessage.delete({ where: { id: existing.id } });
      return res.json({ saved: false });
    }
    await prisma.savedMessage.create({ data: { userId: req.userId!, messageId } });
    return res.json({ saved: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.delete("/saved/:messageId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    await prisma.savedMessage.deleteMany({ where: { userId: req.userId!, messageId: (messageId as string) } });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Scheduled Messages ───

router.get("/scheduled", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const msgs = await prisma.scheduledMessage.findMany({
      where: { userId: req.userId!, sent: false },
      orderBy: { scheduleAt: "asc" },
    });
    return res.json(msgs);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post("/scheduled", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { chatId, text, scheduleAt } = req.body;
    if (!chatId || !scheduleAt) return res.status(400).json({ error: "chatId and scheduleAt required" });
    const msg = await prisma.scheduledMessage.create({
      data: { userId: req.userId!, chatId, text, scheduleAt: new Date(scheduleAt) },
    });
    return res.json(msg);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.delete("/scheduled/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    await prisma.scheduledMessage.deleteMany({ where: { id: (id as string), userId: req.userId! } });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Invite Links with Expiration ───

router.put("/invite/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { expiresInHours, maxUses, joinApproval } = req.body;
    const code = Math.random().toString(36).substring(2, 12);
    const inviteCodeExpiresAt = expiresInHours ? new Date(Date.now() + expiresInHours * 3600000) : null;
    const chat = await prisma.chat.update({
      where: { id: (chatId as string) },
      data: { inviteCode: code, inviteCodeExpiresAt, inviteMaxUses: maxUses || 0, joinApproval: joinApproval || false },
    });
    return res.json({ inviteCode: chat.inviteCode, inviteCodeExpiresAt, inviteMaxUses: chat.inviteMaxUses, joinApproval: chat.joinApproval });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Join Requests ───

router.get("/join-requests/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const requests = await prisma.joinRequest.findMany({
      where: { chatId: (chatId as string), status: "pending" },
      include: { user: { select: { id: true, username: true, avatar: true } } },
      orderBy: { createdAt: "desc" },
    });
    return res.json(requests);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.put("/join-requests/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { status } = req.body; // "approved" | "rejected"
    const request = await prisma.joinRequest.update({
      where: { id: (id as string) },
      data: { status },
    });
    if (status === "approved") {
      await prisma.chatMember.upsert({
        where: { userId_chatId: { userId: request.userId, chatId: request.chatId } },
        create: { userId: request.userId, chatId: request.chatId, role: "member" },
        update: {},
      });
    }
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Stickers ───

router.get("/sticker-packs", authenticate, async (_req: AuthRequest, res: Response) => {
  try {
    const packs = await prisma.stickerPack.findMany({
      include: { stickers: { orderBy: { order: "asc" } }, creator: { select: { id: true, username: true } } },
      orderBy: { createdAt: "desc" },
    });
    return res.json(packs);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post("/sticker-packs", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { name, stickers } = req.body;
    if (!name || !stickers?.length) return res.status(400).json({ error: "name and stickers required" });
    const pack = await prisma.stickerPack.create({
      data: {
        name, creatorId: req.userId!,
        stickers: { create: stickers.map((s: any, i: number) => ({ imageUrl: s.imageUrl, emoji: s.emoji, order: i })) },
      },
      include: { stickers: { orderBy: { order: "asc" } } },
    });
    return res.json(pack);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Subscription / Premium ───

router.get("/subscription", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const sub = await prisma.subscription.findUnique({ where: { userId: req.userId! } });
    return res.json(sub || { tier: "free", userId: req.userId! });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post("/subscription", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { tier } = req.body;
    const validTiers = ["free", "premium", "business"];
    if (!validTiers.includes(tier)) return res.status(400).json({ error: "Invalid tier" });
    const tierPrices: Record<string, number> = { premium: 499, business: 1499 };
    const endDate = tier === "free" ? null : new Date(Date.now() + 30 * 86400000);
    const sub = await prisma.subscription.upsert({
      where: { userId: req.userId! },
      create: { userId: req.userId!, tier, endDate, stripeId: `manual_${Date.now()}` },
      update: { tier, endDate },
    });
    if (tier === "business") {
      await prisma.user.update({ where: { id: req.userId! }, data: { isVerified: true } });
    }
    return res.json(sub);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Business Profile ───

router.get("/business-profile", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const profile = await prisma.businessProfile.findUnique({ where: { userId: req.userId! } });
    return res.json(profile);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.put("/business-profile", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { businessName, category, description, hours, address, website } = req.body;
    const profile = await prisma.businessProfile.upsert({
      where: { userId: req.userId! },
      create: { userId: req.userId!, businessName, category, description, hours, address, website },
      update: { businessName, category, description, hours, address, website },
    });
    return res.json(profile);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Message Translation ───

router.post("/translate", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { text, targetLang } = req.body;
    if (!text) return res.status(400).json({ error: "text required" });
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return res.status(500).json({ error: "AI API key not configured" });
    const prompt = `Translate this message to ${targetLang || "English"}. Only output the translated text, nothing else: ${text}`;
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }) }
    );
    const data: any = await response.json();
    const translated = data.candidates?.[0]?.content?.parts?.[0]?.text || text;
    return res.json({ translated });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Per-message self-destruct timer ───

router.put("/messages/:id/self-destruct", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { hours } = req.body;
    const selfDestructAt = new Date(Date.now() + hours * 3600000);
    await prisma.message.update({ where: { id: (id as string) }, data: { selfDestructAt } });
    return res.json({ selfDestructAt });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Feedback & Help ───

router.post("/feedback", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { message } = req.body;
    if (!message?.trim()) return res.status(400).json({ error: "Message required" });
    await prisma.feedback.create({ data: { userId: req.userId!, message: message.trim() } });
    return res.json({ ok: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Invite a Friend ───

router.get("/invite-code", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    let user = await prisma.user.findUnique({ where: { id: req.userId! }, select: { id: true, referralCode: true } });
    if (!user?.referralCode) {
      const code = Math.random().toString(36).substring(2, 10).toUpperCase();
      user = await prisma.user.update({ where: { id: req.userId! }, data: { referralCode: code }, select: { id: true, referralCode: true } });
    }
    return res.json({ referralCode: user.referralCode });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post("/redeem-invite/:code", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const code = req.params.code as string;
    const inviter = await prisma.user.findUnique({ where: { referralCode: code } });
    if (!inviter) return res.status(404).json({ error: "Invalid invite code" });
    if (inviter.id === req.userId) return res.status(400).json({ error: "Cannot redeem your own code" });

    // Check if DM already exists
    const existing = await prisma.chat.findFirst({
      where: {
        isGroup: false,
        AND: [
          { members: { some: { userId: inviter.id } } },
          { members: { some: { userId: req.userId! } } },
        ],
      },
    });
    if (existing) return res.json({ chatId: existing.id, name: existing.name, alreadyExisted: true });

    const chat = await prisma.chat.create({
      data: {
        isGroup: false,
        members: { createMany: { data: [{ userId: inviter.id }, { userId: req.userId! }] } },
      },
    });
    return res.json({ chatId: chat.id, name: chat.name, alreadyExisted: false });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
