import { Response } from "express";`nimport { Router, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate, AuthRequest } from "../middleware/auth";
import { emitToUser } from "../sockets";

const router = Router();
const prisma = new PrismaClient();

// 1. Temporal Zones

router.get("/temporal-zone/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { chatId } = req.params;
    const chat = await prisma.chat.findUnique({ where: { id: chatId }, select: { temporalZone: true } });
    if (!chat) return res.status(404).json({ error: "Chat not found" });
    return res.json({ temporalZone: chat.temporalZone });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

router.put("/temporal-zone/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { chatId } = req.params;
    const { temporalZone } = req.body;
const valid = ["permanent", "24h", "30d", "7d", "3d", "1h"];
  if (!temporalZone || !valid.includes(temporalZone)) {
    return res.status(400).json({ error: `temporalZone must be one of: ${valid.join(", ")}` });
  }
  const chat = await prisma.chat.update({ where: { id: chatId }, data: { temporalZone } });

  return res.json({ success: true, temporalZone: chat.temporalZone });
    return res.json({ temporalZone: chat.temporalZone });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

// 2. Reaction Queries — Reminders

router.post("/reminders", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { messageId, hours } = req.body;
    if (!messageId || hours == null) {
      return res.status(400).json({ error: "messageId and hours are required" });
    }
    const message = await prisma.message.findUnique({ where: { id: messageId } });
    if (!message) return res.status(404).json({ error: "Message not found" });

    const remindAt = new Date(Date.now() + hours * 60 * 60 * 1000);
    const reminder = await prisma.reminder.create({
      data: { userId: req.userId!, messageId, remindAt },
    });
    return res.json(reminder);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

router.get("/reminders", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const reminders = await prisma.reminder.findMany({
      where: { userId: req.userId!, delivered: false },
      include: { message: true },
      orderBy: { remindAt: "asc" },
    });
    return res.json(reminders);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

router.post("/reminders/:id/dismiss", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const reminder = await prisma.reminder.findUnique({ where: { id } });
    if (!reminder) return res.status(404).json({ error: "Reminder not found" });
    if (reminder.userId !== req.userId!) return res.status(403).json({ error: "Not authorized" });

    const updated = await prisma.reminder.update({ where: { id }, data: { delivered: true } });
    return res.json(updated);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

// 2. Reaction Queries — Eyeballs

router.post("/eyeballs", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { messageId } = req.body;
    if (!messageId) return res.status(400).json({ error: "messageId is required" });

    const existing = await prisma.eyeballBookmark.findUnique({
      where: { userId_messageId: { userId: req.userId!, messageId } },
    });
    if (existing) return res.json(existing);

    const bookmark = await prisma.eyeballBookmark.create({
      data: { userId: req.userId!, messageId },
    });
    return res.json(bookmark);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

router.get("/eyeballs/unread", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const bookmarks = await prisma.eyeballBookmark.findMany({
      where: { userId: req.userId!, read: false },
      include: { message: true },
      orderBy: { createdAt: "desc" },
    });

    const grouped: Record<string, typeof bookmarks> = {};
    for (const b of bookmarks) {
      const d = new Date(b.createdAt);
      const dayOfWeek = d.getUTCDay();
      const diff = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      const weekStart = new Date(d);
      weekStart.setUTCDate(d.getUTCDate() - diff);
      weekStart.setUTCHours(0, 0, 0, 0);
      const key = weekStart.toISOString();
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(b);
    }
    return res.json(grouped);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

router.post("/eyeballs/:id/read", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const bookmark = await prisma.eyeballBookmark.findUnique({ where: { id } });
    if (!bookmark) return res.status(404).json({ error: "Bookmark not found" });
    if (bookmark.userId !== req.userId!) return res.status(403).json({ error: "Not authorized" });

    const updated = await prisma.eyeballBookmark.update({ where: { id }, data: { read: true } });
    return res.json(updated);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

router.get("/eyeballs/digest", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const now = new Date();
    const dayOfWeek = now.getUTCDay();
    const diff = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const weekStart = new Date(now);
    weekStart.setUTCDate(now.getUTCDate() - diff);
    weekStart.setUTCHours(0, 0, 0, 0);

    const count = await prisma.eyeballBookmark.count({
      where: {
        userId: req.userId!,
        read: false,
        createdAt: { gte: weekStart },
      },
    });
    return res.json({ weekStart: weekStart.toISOString(), unreadCount: count });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

// 3. Context Anchors

router.post("/anchor", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { messageId, lat, lng, radius, label } = req.body;
    if (!messageId) return res.status(400).json({ error: "messageId is required" });

    const message = await prisma.message.findUnique({ where: { id: messageId } });
    if (!message) return res.status(404).json({ error: "Message not found" });
    if (message.senderId !== req.userId!) return res.status(403).json({ error: "Only the sender can set an anchor" });

    const updated = await prisma.message.update({
      where: { id: messageId },
      data: { anchorLat: lat, anchorLng: lng, anchorRadius: radius, anchorLabel: label },
    });
    return res.json(updated);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

router.get("/nearby/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { chatId } = req.params;
    const lat = parseFloat(req.query.lat as string);
    const lng = parseFloat(req.query.lng as string);
    if (isNaN(lat) || isNaN(lng)) return res.status(400).json({ error: "lat and lng query params are required" });

    const messages = await prisma.message.findMany({
      where: {
        chatId,
        anchorLat: { not: null },
        anchorLng: { not: null },
      },
    });

    const nearby = messages.filter((m) => {
      const dist = Math.sqrt(Math.pow(lat - m.anchorLat!, 2) + Math.pow(lng - m.anchorLng!, 2)) * 111000;
      return dist <= (m.anchorRadius ?? 0);
    });

    return res.json(nearby);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

// 4. Interruptibility Radar

const VALID_MODES = ["available", "deep_focus", "in_transit", "recharge", "urgent_only"];

router.put("/presence", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { mode } = req.body;
    if (!mode || !VALID_MODES.includes(mode)) {
      return res.status(400).json({ error: `mode must be one of: ${VALID_MODES.join(", ")}` });
    }
    const user = await prisma.user.update({ where: { id: req.userId! }, data: { presenceMode: mode } });
    return res.json({ presenceMode: user.presenceMode });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

router.get("/presence/:userId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { userId } = req.params;
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { presenceMode: true } });
    if (!user) return res.status(404).json({ error: "User not found" });
    return res.json({ presenceMode: user.presenceMode });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

// 5. Parallel Drafts (Branches)

router.post("/branches", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { chatId, parentMessageId, title } = req.body;
    if (!chatId || !parentMessageId) {
      return res.status(400).json({ error: "chatId and parentMessageId are required" });
    }
    const parent = await prisma.message.findUnique({ where: { id: parentMessageId } });
    if (!parent || parent.chatId !== chatId) {
      return res.status(404).json({ error: "Parent message not found in this chat" });
    }

    const branch = await prisma.branch.create({
      data: { chatId, parentMessageId, creatorId: req.userId!, title: title || null },
      include: { branchMessages: true },
    });
    return res.json(branch);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

router.get("/branches/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { chatId } = req.params;
    const branches = await prisma.branch.findMany({
      where: { chatId, creatorId: req.userId! },
      include: { branchMessages: true },
      orderBy: { createdAt: "desc" },
    });
    return res.json(branches);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

router.post("/branches/:id/messages", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { text } = req.body;
    if (!text) return res.status(400).json({ error: "text is required" });

    const branch = await prisma.branch.findUnique({ where: { id } });
    if (!branch) return res.status(404).json({ error: "Branch not found" });
    if (branch.creatorId !== req.userId!) return res.status(403).json({ error: "Not authorized" });

    const message = await prisma.branchMessage.create({
      data: { branchId: id, text, senderId: req.userId! },
    });
    return res.json(message);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

router.post("/branches/:id/merge", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const branch = await prisma.branch.findUnique({
      where: { id },
      include: { branchMessages: { orderBy: { createdAt: "asc" } } },
    });
    if (!branch) return res.status(404).json({ error: "Branch not found" });
    if (branch.creatorId !== req.userId!) return res.status(403).json({ error: "Not authorized" });

    const mergedText = branch.branchMessages.map((m) => `↳ ${m.text}`).join("\n");
    if (!mergedText) return res.status(400).json({ error: "Branch has no messages to merge" });

    const [updatedBranch, message] = await prisma.$transaction([
      prisma.branch.update({ where: { id }, data: { status: "merged" } }),
      prisma.message.create({
        data: { text: mergedText, senderId: req.userId!, chatId: branch.chatId },
      }),
    ]);

    return res.json({ branch: updatedBranch, message });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

router.delete("/branches/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const branch = await prisma.branch.findUnique({ where: { id } });
    if (!branch) return res.status(404).json({ error: "Branch not found" });
    if (branch.creatorId !== req.userId!) return res.status(403).json({ error: "Not authorized" });
    if (branch.status !== "draft") return res.status(400).json({ error: "Can only delete draft branches" });

    await prisma.branch.delete({ where: { id } });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

// 6. Syntactic Sugar (Tone Shifting)

const VALID_TONES = ["warm", "formal", "urgent", "casual", "dry"];

router.post("/tone-shift", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { text, tone } = req.body;
    if (!text || !tone) return res.status(400).json({ error: "text and tone are required" });
    if (!VALID_TONES.includes(tone)) {
      return res.status(400).json({ error: `tone must be one of: ${VALID_TONES.join(", ")}` });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return res.status(500).json({ error: "AI API key not configured" });

    const prompt = `Rewrite this message in a ${tone} tone. Keep the same meaning. Only output the rewritten text, nothing else: ${text}`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
        }),
      }
    );

    if (!response.ok) {
      const err = await response.text();
      return res.status(response.status).json({ error: err });
    }

    const data: any = await response.json();
    const rewritten = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
    return res.json({ rewritten });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

// 7. Nudge Toll

router.post("/nudge", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { recipientId, chatId } = req.body;
    if (!recipientId || !chatId) return res.status(400).json({ error: "recipientId and chatId are required" });

    const sender = await prisma.user.findUnique({ where: { id: req.userId! } });
    if (!sender) return res.status(404).json({ error: "User not found" });
    if (sender.nudgeTokens <= 0) return res.status(400).json({ error: "No nudge tokens remaining" });

    const [updatedUser, nudge] = await prisma.$transaction([
      prisma.user.update({ where: { id: req.userId! }, data: { nudgeTokens: { decrement: 1 } } }),
      prisma.nudge.create({ data: { senderId: req.userId!, recipientId, chatId } }),
    ]);

    const senderInfo = await prisma.user.findUnique({
      where: { id: req.userId! },
      select: { id: true, username: true, avatar: true },
    });

    emitToUser(recipientId, "nudge-received", {
      senderId: req.userId!,
      sender: senderInfo,
      chatId,
    });

    return res.json({ success: true, tokensRemaining: updatedUser.nudgeTokens });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

router.get("/nudge-tokens", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId! }, select: { nudgeTokens: true } });
    if (!user) return res.status(404).json({ error: "User not found" });
    return res.json({ nudgeTokens: user.nudgeTokens });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
});

router.post("/mood/sync", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { roomId, mood } = req.body;
    console.log('Mood sync body:', { roomId, mood });

    const validMoods = ["chill", "study", "party", "focus", "love", "gaming", "movie", "coffee"];
    const moodEffects: Record<string, { background: string; music: string; emoji: string }> = {
      chill: { background: '#8B4513', music: 'lofi', emoji: '😌' },
      study: { background: '#f0f4ff', music: 'lofi', emoji: '📚' },
      party: { background: '#ff00ff', music: 'edm', emoji: '🎉' },
      focus: { background: '#2F4F4F', music: 'classical', emoji: '🎯' },
      love: { background: '#FF1493', music: 'romantic', emoji: '❤️' },
      gaming: { background: '#1a1a2e', music: 'game', emoji: '🎮' },
      movie: { background: '#000000', music: 'cinematic', emoji: '🎬' },
      coffee: { background: '#6F4E37', music: 'acoustic', emoji: '☕' },
    };

    if (!validMoods.includes(mood)) {
      return res.status(400).json({ error: 'Invalid mood' });
    }

    const effect = moodEffects[mood] || moodEffects.chill;

    // Broadcast to chat room via socket
    const { emitToUser } = require("../sockets");
    emitToUser(roomId, "mood-sync", { mood, effect, by: req.userId });

    return res.json({ success: true, mood, effect });
  } catch (error) {
    console.error('Mood sync error:', error);
    return res.status(500).json({ error: 'Failed to sync mood' });
  }
});

export default router;

