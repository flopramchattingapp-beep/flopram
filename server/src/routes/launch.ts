import { Router, Request, Response } from "express";
import { PrismaClient } from "@prisma/client";
import crypto from "crypto";
import { authenticate, AuthRequest } from "../middleware/auth";
import { requireTier, getEffectiveTier, tierAtLeast, getStorageUsed, FREE_STORAGE_BYTES } from "../middleware/subscription";
import { aiLimiter } from "../middleware/rateLimit";
import {
  validateBusinessProfileInput,
  upsertBusinessProfile,
  toPublicBusiness,
  normalizeBusinessSearchParams,
  BUSINESS_PUBLIC_SELECT,
} from "../lib/business";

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
    const folder = await prisma.chatFolder.findFirst({ where: { id: req.params.id, userId: req.userId! } });
    if (!folder) return res.status(404).json({ error: "Folder not found" });
    await prisma.folderChat.deleteMany({ where: { folderId: req.params.id } });
    const updated = await prisma.chatFolder.update({
      where: { id: req.params.id },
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
    await prisma.chatFolder.deleteMany({ where: { id: req.params.id, userId: req.userId! } });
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
    await prisma.savedMessage.deleteMany({ where: { userId: req.userId!, messageId: req.params.messageId } });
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
    // 4.4.6 — same validation as POST /api/messages/schedule: future
    // date, within 14 days. Previously any date was accepted (past dates
    // fired on the next worker tick) and the caller was never checked to
    // be a member of the chat they were scheduling into.
    const at = new Date(scheduleAt);
    if (Number.isNaN(at.getTime())) return res.status(400).json({ error: "scheduleAt must be a valid date" });
    if (at.getTime() <= Date.now()) return res.status(400).json({ error: "scheduleAt must be in the future" });
    if (at.getTime() - Date.now() > 14 * 24 * 60 * 60 * 1000) {
      return res.status(400).json({ error: "scheduleAt must be within 14 days" });
    }
    const member = await prisma.chatMember.findFirst({
      where: { chatId, userId: req.userId },
    });
    if (!member) return res.status(403).json({ error: "Not a member" });
    const msg = await prisma.scheduledMessage.create({
      data: { userId: req.userId!, chatId, text, scheduleAt: at },
    });
    return res.json(msg);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.delete("/scheduled/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    await prisma.scheduledMessage.deleteMany({ where: { id: req.params.id, userId: req.userId! } });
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
      where: { id: req.params.chatId },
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
      where: { chatId: req.params.chatId, status: "pending" },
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
      where: { id: req.params.id },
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
    const { name, stickers, premium } = req.body;
    if (!name || !stickers?.length) return res.status(400).json({ error: "name and stickers required" });
    // Only Premium/Business creators may publish premium (locked) packs.
    // Everyone else's packs are free for all.
    let wantPremium = premium === true;
    if (wantPremium) {
      const tier = await getEffectiveTier(req.userId!);
      if (!tierAtLeast(tier, "premium")) wantPremium = false;
    }
    const pack = await prisma.stickerPack.create({
      data: {
        name, creatorId: req.userId!, premium: wantPremium,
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
    const tier = await getEffectiveTier(req.userId!);
    const used = await getStorageUsed(req.userId!);
    return res.json({
      ...(sub || { tier: "free", userId: req.userId! }),
      effectiveTier: tier,
      storageUsed: used,
      storageLimit: tier === "free" ? FREE_STORAGE_BYTES : null,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post("/subscription", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { tier } = req.body;
    const validTiers = ["free", "premium", "business"];
    if (!validTiers.includes(tier)) return res.status(400).json({ error: "Invalid tier" });
    // NOTE: manual/test billing — no payment provider is connected, so
    // choosing a paid tier records it directly (stripeId documents that).
    // Connect Stripe/Mobile-Money checkout here before charging real users:
    // verify the payment first, then run the upsert below.
    const endDate = tier === "free" ? null : new Date(Date.now() + 30 * 86400000);
    const sub = await prisma.subscription.upsert({
      where: { userId: req.userId! },
      create: { userId: req.userId!, tier, endDate, stripeId: `manual_${Date.now()}` },
      update: { tier, endDate },
    });
    if (tier === "business") {
      await prisma.user.update({ where: { id: req.userId! }, data: { isVerified: true } });
    } else if (tier === "free") {
      await prisma.user.update({ where: { id: req.userId! }, data: { isVerified: false } });
    }
    const effectiveTier = await getEffectiveTier(req.userId!);
    return res.json({ ...sub, tier: sub.tier, effectiveTier });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Storage usage ───

router.get("/storage", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const tier = await getEffectiveTier(req.userId!);
    const used = await getStorageUsed(req.userId!);
    return res.json({
      used,
      limit: tier === "free" ? FREE_STORAGE_BYTES : null,
      tier,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Business analytics (Business tier) ───

router.get("/analytics", authenticate, requireTier("business"), async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const since = new Date(Date.now() - 30 * 86400000);
    const [sent, received, perDay, topChats] = await Promise.all([
      prisma.message.count({ where: { senderId: userId, createdAt: { gte: since } } }),
      prisma.message.count({
        where: { senderId: { not: userId }, chat: { members: { some: { userId } } }, createdAt: { gte: since } },
      }),
      prisma.$queryRaw<{ day: string; sent: number }[]>`
        SELECT to_char("createdAt", 'YYYY-MM-DD') AS day, COUNT(*)::int AS sent
        FROM "Message" WHERE "senderId" = ${userId} AND "createdAt" >= ${since}
        GROUP BY day ORDER BY day ASC`,
      prisma.chat.findMany({
        where: { members: { some: { userId } } },
        select: {
          id: true, name: true, isGroup: true,
          _count: { select: { messages: true } },
        },
        orderBy: { messages: { _count: "desc" } },
        take: 5,
      }),
    ]);
    return res.json({ periodDays: 30, sent, received, perDay, topChats });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Business API tokens (Business tier) ───
// Tokens authenticate as the owner via the X-API-Key header (see
// middleware/auth). List shows prefixes only; the secret is shown once.

router.get("/api-tokens", authenticate, requireTier("business"), async (req: AuthRequest, res: Response) => {
  try {
    const tokens = await prisma.businessApiToken.findMany({
      where: { userId: req.userId! },
      select: { id: true, name: true, prefix: true, lastUsedAt: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    });
    return res.json(tokens);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post("/api-tokens", authenticate, requireTier("business"), async (req: AuthRequest, res: Response) => {
  try {
    const { name } = req.body as { name?: string };
    const secret = `flopram_${crypto.randomBytes(32).toString("hex")}`;
    const tokenHash = crypto.createHash("sha256").update(secret).digest("hex");
    const rec = await prisma.businessApiToken.create({
      data: {
        userId: req.userId!,
        name: String(name || "API token").slice(0, 60),
        tokenHash,
        prefix: secret.slice(0, 12),
      },
    });
    return res.status(201).json({ ...rec, token: secret });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.delete("/api-tokens/:id", authenticate, requireTier("business"), async (req: AuthRequest, res: Response) => {
  try {
    await prisma.businessApiToken.deleteMany({ where: { id: req.params.id, userId: req.userId! } });
    return res.json({ ok: true });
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
    const parsed = validateBusinessProfileInput(req.body);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    // Ownership is derived from the authenticated identity: callers can
    // only ever write the profile whose userId matches their own.
    const profile = await upsertBusinessProfile(prisma, req.userId!, parsed.value!);
    return res.json(profile);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Business discovery (public identity subset only) ───
// v1: a Business is one User's public identity (owner-managed, no staff).
// These endpoints never expose email, phone, tokens, or internals —
// see toPublicBusiness. Search requires a query or category so the
// endpoint cannot be used to dump every profile.

const PUBLIC_PROFILE_SELECT = BUSINESS_PUBLIC_SELECT;

router.get("/businesses", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = normalizeBusinessSearchParams(req.query as any);
    if (!parsed.ok) return res.status(400).json({ error: parsed.error });
    const { q, category, limit } = parsed;
    const rows = await prisma.businessProfile.findMany({
      where: {
        ...(category ? { category } : {}),
        ...(q
          ? {
              OR: [
                { businessName: { contains: q, mode: "insensitive" } },
                { category: { contains: q, mode: "insensitive" } },
                { description: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      select: PUBLIC_PROFILE_SELECT,
      orderBy: { updatedAt: "desc" },
      take: limit,
    });
    return res.json(rows.map(toPublicBusiness));
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.get("/businesses/categories", authenticate, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await prisma.businessProfile.findMany({
      where: { category: { not: null } },
      select: { category: true },
      distinct: ["category"],
      orderBy: { category: "asc" },
      take: 50,
    });
    // 4.4.5 — Prisma `distinct: ["category"]` is case-sensitive in
    // Postgres, so "Fashions" and "fashions" used to appear as two chips.
    // Dedupe case-insensitively, keeping the first-seen casing.
    const seenCategories = new Set<string>();
    const categories = rows
      .map((r) => (r.category || "").trim())
      .filter((c) => c.length > 0)
      .filter((c) => {
        const key = c.toLowerCase();
        if (seenCategories.has(key)) return false;
        seenCategories.add(key);
        return true;
      })
      .slice(0, 50);
    return res.json(categories);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.get("/businesses/:userId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const row = await prisma.businessProfile.findUnique({
      where: { userId: req.params.userId },
      select: PUBLIC_PROFILE_SELECT,
    });
    if (!row) return res.status(404).json({ error: "Business not found" });
    return res.json(toPublicBusiness(row));
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ─── Message Translation ───

router.post("/translate", authenticate, aiLimiter, requireTier("premium"), async (req: AuthRequest, res: Response) => {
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
    await prisma.message.update({ where: { id: req.params.id }, data: { selfDestructAt } });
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
    // Paid tiers get priority support: the tier travels with the ticket.
    const tier = await getEffectiveTier(req.userId!);
    await prisma.feedback.create({ data: { userId: req.userId!, message: message.trim(), tier } });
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
