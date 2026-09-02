import { Router } from "express";
import { Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate, AuthRequest } from "../middleware/auth";
import { upload } from "../middleware/upload";

const router = Router();
const prisma = new PrismaClient();

router.get("/", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const search = req.query.search as string || "";
    const page = parseInt(req.query.page as string) || 1;
    const limit = 50;

    const where = search
      ? { name: { contains: search, mode: "insensitive" as const }, isPersonal: false }
      : { isPersonal: false };

    const [channels, total] = await Promise.all([
      prisma.channel.findMany({
        where,
        include: {
          creator: { select: { id: true, username: true, avatar: true } },
          _count: { select: { followers: true, messages: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.channel.count({ where }),
    ]);

    const myFollows = await prisma.channelFollower.findMany({
      where: { userId },
      select: { channelId: true },
    });
    const myFollowIds = new Set(myFollows.map((f) => f.channelId));

    const enriched = channels.map((c) => ({
      ...c,
      isFollowing: myFollowIds.has(c.id),
    }));

    res.json({ channels: enriched, total, page, pages: Math.ceil(total / limit) });
  } catch (err) {
    console.error("Failed to fetch channels:", err);
    res.status(500).json({ error: "Failed to fetch channels" });
  }
});

router.get("/my", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const owned = await prisma.channel.findMany({
      where: { creatorId: userId },
      include: {
        creator: { select: { id: true, username: true, avatar: true } },
        _count: { select: { followers: true, messages: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    const follows = await prisma.channelFollower.findMany({
      where: { userId, channel: { creatorId: { not: userId } } },
      include: {
        channel: {
          include: {
            creator: { select: { id: true, username: true, avatar: true } },
            _count: { select: { followers: true, messages: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    const all = [
      ...owned.map((c) => ({ ...c, isFollowing: true })),
      ...follows.map((f) => ({ ...f.channel, isFollowing: true })),
    ];
    res.json(all);
  } catch (err) {
    console.error("Failed to fetch followed channels:", err);
    res.status(500).json({ error: "Failed to fetch followed channels" });
  }
});

router.get("/my-personal", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    let channel = await prisma.channel.findFirst({
      where: { creatorId: userId, isPersonal: true },
      include: {
        creator: { select: { id: true, username: true, avatar: true } },
        _count: { select: { followers: true, messages: true } },
      },
    });

    if (!channel) {
      const userData = await prisma.user.findUnique({ where: { id: userId } });
      channel = await prisma.channel.create({
        data: {
          name: `${userData?.username || "User"}'s Channel`,
          description: `Personal channel of ${userData?.username || "User"}`,
          creatorId: userId,
          isPersonal: true,
          followers: { create: { userId } },
        },
        include: {
          creator: { select: { id: true, username: true, avatar: true } },
          _count: { select: { followers: true, messages: true } },
        },
      });
    }

    res.json({ ...channel, isFollowing: true });
  } catch (err) {
    console.error("Failed to fetch personal channel:", err);
    res.status(500).json({ error: "Failed to fetch personal channel" });
  }
});

router.get("/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const channel = await prisma.channel.findUnique({
      where: { id: (id as string) },
      include: {
        creator: { select: { id: true, username: true, avatar: true } },
        _count: { select: { followers: true, messages: true } },
      },
    });
    if (!channel) return res.status(404).json({ error: "Channel not found" });

    const follow = await prisma.channelFollower.findUnique({
      where: { channelId_userId: { channelId: channel.id, userId } },
    });

    res.json({ ...channel, isFollowing: !!follow });
  } catch (err) {
    console.error("Failed to fetch channel:", err);
    res.status(500).json({ error: "Failed to fetch channel" });
  }
});

router.post("/", authenticate, upload.single("avatar"), async (req: AuthRequest, res: Response) => {
  try {
    const { name, description } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: "Name is required" });

    const channel = await prisma.channel.create({
      data: {
        name: name.trim(),
        description: description?.trim() || null,
        avatar: req.file ? `/uploads/${req.file.filename}` : null,
        creatorId: req.userId!,
        followers: { create: { userId: req.userId! } },
      },
      include: {
        creator: { select: { id: true, username: true, avatar: true } },
        _count: { select: { followers: true, messages: true } },
      },
    });
    res.status(201).json({ ...channel, isFollowing: true });
  } catch (err) {
    console.error("Failed to create channel:", err);
    res.status(500).json({ error: "Failed to create channel" });
  }
});

router.put("/:id", authenticate, upload.single("avatar"), async (req: AuthRequest, res: Response) => {
  try {
    const channel = await prisma.channel.findUnique({ where: { id: (id as string) } });
    if (!channel) return res.status(404).json({ error: "Channel not found" });
    if (channel.creatorId !== req.userId) {
      return res.status(403).json({ error: "Only the creator can edit" });
    }

    const data: any = {};
    if (req.body.name) data.name = req.body.name.trim();
    if (req.body.description !== undefined) data.description = req.body.description?.trim() || null;
    if (req.file) data.avatar = `/uploads/${req.file.filename}`;

    const updated = await prisma.channel.update({
      where: { id: (id as string) },
      data,
      include: {
        creator: { select: { id: true, username: true, avatar: true } },
        _count: { select: { followers: true, messages: true } },
      },
    });
    res.json(updated);
  } catch (err) {
    console.error("Failed to update channel:", err);
    res.status(500).json({ error: "Failed to update channel" });
  }
});

router.delete("/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const channel = await prisma.channel.findUnique({ where: { id: (id as string) } });
    if (!channel) return res.status(404).json({ error: "Channel not found" });
    if (channel.creatorId !== req.userId) {
      return res.status(403).json({ error: "Only the creator can delete" });
    }
    await prisma.channel.delete({ where: { id: (id as string) } });
    res.json({ ok: true });
  } catch (err) {
    console.error("Failed to delete channel:", err);
    res.status(500).json({ error: "Failed to delete channel" });
  }
});

router.post("/:id/follow", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const existing = await prisma.channelFollower.findUnique({
      where: { channelId_userId: { channelId: (id as string), userId: req.userId! } },
    });
    if (existing) return res.status(400).json({ error: "Already following" });

    await prisma.channelFollower.create({
      data: { channelId: (req.params.id as string), userId: req.userId! },
    });
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error("Failed to follow channel:", err);
    res.status(500).json({ error: "Failed to follow channel" });
  }
});

router.post("/:id/unfollow", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const channel = await prisma.channel.findUnique({ where: { id: (id as string) } });
    if (!channel) return res.status(404).json({ error: "Channel not found" });
    if (channel.creatorId === req.userId) {
      return res.status(400).json({ error: "Creator cannot unfollow" });
    }

    await prisma.channelFollower.delete({
      where: { channelId_userId: { channelId: (id as string), userId: req.userId! } },
    });
    res.json({ ok: true });
  } catch (err) {
    console.error("Failed to unfollow channel:", err);
    res.status(500).json({ error: "Failed to unfollow channel" });
  }
});

router.post("/:id/messages", authenticate, upload.single("file"), async (req: AuthRequest, res: Response) => {
  try {
    const channel = await prisma.channel.findUnique({ where: { id: (id as string) } });
    if (!channel) return res.status(404).json({ error: "Channel not found" });
    if (channel.creatorId !== req.userId) {
      return res.status(403).json({ error: "Only the channel creator can post" });
    }

    const { text, type } = req.body;
    const fileUrl = req.file ? `/uploads/${req.file.filename}` : null;

    const message = await prisma.channelMessage.create({
      data: {
        text: text || null,
        type: type || (req.file ? "file" : "text"),
        fileUrl,
        fileName: req.file?.originalname || null,
        channelId: (req.params.id as string),
      },
    });
    res.status(201).json(message);
  } catch (err) {
    console.error("Failed to post message:", err);
    res.status(500).json({ error: "Failed to post message" });
  }
});

router.get("/:id/messages", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = 50;

    const messages = await prisma.channelMessage.findMany({
      where: { channelId: (id as string) },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    });

    res.json(messages);
  } catch (err) {
    console.error("Failed to fetch messages:", err);
    res.status(500).json({ error: "Failed to fetch messages" });
  }
});

router.put("/:channelId/messages/:messageId/react", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { emoji } = req.body;
    if (!emoji) return res.status(400).json({ error: "emoji required" });

    const message = await prisma.channelMessage.findUnique({
      where: { id: (messageId as string) },
    });
    if (!message) return res.status(404).json({ error: "Message not found" });

    const reactions = JSON.parse(message.reactions || "{}");
    const userReactions: string[] = reactions[req.userId!] || [];
    if (userReactions.includes(emoji)) {
      reactions[req.userId!] = userReactions.filter((e) => e !== emoji);
    } else {
      reactions[req.userId!] = [...userReactions, emoji];
    }

    const updated = await prisma.channelMessage.update({
      where: { id: (messageId as string) },
      data: { reactions: JSON.stringify(reactions) },
    });
    res.json(updated);
  } catch (err) {
    console.error("Failed to react:", err);
    res.status(500).json({ error: "Failed to react" });
  }
});

router.delete("/:channelId/messages/:messageId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const channel = await prisma.channel.findUnique({ where: { id: (channelId as string) } });
    if (!channel) return res.status(404).json({ error: "Channel not found" });
    if (channel.creatorId !== req.userId) {
      return res.status(403).json({ error: "Only creator can delete messages" });
    }

    await prisma.channelMessage.delete({ where: { id: (messageId as string) } });
    res.json({ ok: true });
  } catch (err) {
    console.error("Failed to delete message:", err);
    res.status(500).json({ error: "Failed to delete message" });
  }
});

export async function cleanupOldChannelMessages() {
  try {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const result = await prisma.channelMessage.deleteMany({
      where: { createdAt: { lt: thirtyDaysAgo } },
    });
    if (result.count > 0) {
      console.log(`Cleaned up ${result.count} old channel messages`);
    }
  } catch (err) {
    console.error("Channel message cleanup error:", err);
  }
}

export default router;
