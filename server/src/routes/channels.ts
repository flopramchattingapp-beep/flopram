import { Router } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate, AuthRequest } from "../middleware/auth";
import { getUploadedFileUrl, upload } from "../middleware/upload";
import { sendPushNotification } from "./push";

const router = Router();
const prisma = new PrismaClient();

router.get("/", authenticate, async (req: AuthRequest, res) => {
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

router.get("/my", authenticate, async (req: AuthRequest, res) => {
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

router.get("/my-personal", authenticate, async (req: AuthRequest, res) => {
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

/**
 * GET /user/:userId/personal — another user's personal channel, with
 * whether the requester follows it. Profiles use this to show "their
 * channel" with a Follow/Unfollow action. Personal channels are
 * auto-created lazily: viewing someone's profile creates theirs on demand
 * (matching /my-personal semantics), so it is always addressable.
 */
router.get("/user/:userId/personal", authenticate, async (req: AuthRequest, res) => {
  try {
    const requesterId = req.userId!;
    const owner = await prisma.user.findUnique({
      where: { id: req.params.userId },
      select: { id: true, username: true, avatar: true },
    });
    if (!owner) return res.status(404).json({ error: "User not found" });

    let channel = await prisma.channel.findFirst({
      where: { creatorId: owner.id, isPersonal: true },
      include: {
        creator: { select: { id: true, username: true, avatar: true } },
        _count: { select: { followers: true, messages: true } },
      },
    });

    if (!channel) {
      channel = await prisma.channel.create({
        data: {
          name: `${owner.username || "User"}'s Channel`,
          description: `Personal channel of ${owner.username || "User"}`,
          creatorId: owner.id,
          isPersonal: true,
        },
        include: {
          creator: { select: { id: true, username: true, avatar: true } },
          _count: { select: { followers: true, messages: true } },
        },
      });
    }

    const follow = await prisma.channelFollower.findUnique({
      where: { channelId_userId: { channelId: channel.id, userId: requesterId } },
    });
    res.json({ ...channel, isFollowing: !!follow });
  } catch (err) {
    console.error("Failed to fetch user personal channel:", err);
    res.status(500).json({ error: "Failed to fetch user personal channel" });
  }
});

router.get("/:id", authenticate, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const channel = await prisma.channel.findUnique({
      where: { id: req.params.id },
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

router.post("/", authenticate, upload.single("avatar"), async (req: AuthRequest, res) => {
  try {
    const { name, description } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: "Name is required" });

    const channel = await prisma.channel.create({
      data: {
        name: name.trim(),
        description: description?.trim() || null,
        avatar: req.file ? getUploadedFileUrl(req.file) : null,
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

router.put("/:id", authenticate, upload.single("avatar"), async (req: AuthRequest, res) => {
  try {
    const channel = await prisma.channel.findUnique({ where: { id: req.params.id } });
    if (!channel) return res.status(404).json({ error: "Channel not found" });
    if (channel.creatorId !== req.userId) {
      return res.status(403).json({ error: "Only the creator can edit" });
    }

    const data: any = {};
    if (req.body.name) data.name = req.body.name.trim();
    if (req.body.description !== undefined) data.description = req.body.description?.trim() || null;
    if (req.file) data.avatar = getUploadedFileUrl(req.file);

    const updated = await prisma.channel.update({
      where: { id: req.params.id },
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

router.delete("/:id", authenticate, async (req: AuthRequest, res) => {
  try {
    const channel = await prisma.channel.findUnique({ where: { id: req.params.id } });
    if (!channel) return res.status(404).json({ error: "Channel not found" });
    if (channel.creatorId !== req.userId) {
      return res.status(403).json({ error: "Only the creator can delete" });
    }
    await prisma.channel.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) {
    console.error("Failed to delete channel:", err);
    res.status(500).json({ error: "Failed to delete channel" });
  }
});

router.post("/:id/follow", authenticate, async (req: AuthRequest, res) => {
  try {
    const existing = await prisma.channelFollower.findUnique({
      where: { channelId_userId: { channelId: req.params.id, userId: req.userId! } },
    });
    if (existing) return res.status(400).json({ error: "Already following" });

    await prisma.channelFollower.create({
      data: { channelId: req.params.id, userId: req.userId! },
    });
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error("Failed to follow channel:", err);
    res.status(500).json({ error: "Failed to follow channel" });
  }
});

router.post("/:id/unfollow", authenticate, async (req: AuthRequest, res) => {
  try {
    const channel = await prisma.channel.findUnique({ where: { id: req.params.id } });
    if (!channel) return res.status(404).json({ error: "Channel not found" });
    if (channel.creatorId === req.userId) {
      return res.status(400).json({ error: "Creator cannot unfollow" });
    }

    await prisma.channelFollower.delete({
      where: { channelId_userId: { channelId: req.params.id, userId: req.userId! } },
    });
    res.json({ ok: true });
  } catch (err) {
    console.error("Failed to unfollow channel:", err);
    res.status(500).json({ error: "Failed to unfollow channel" });
  }
});

router.post("/:id/messages", authenticate, upload.single("file"), async (req: AuthRequest, res) => {
  try {
    const channel = await prisma.channel.findUnique({ where: { id: req.params.id } });
    if (!channel) return res.status(404).json({ error: "Channel not found" });
    if (channel.creatorId !== req.userId) {
      return res.status(403).json({ error: "Only the channel creator can post" });
    }

    const { text, type } = req.body;
    const fileUrl = req.file ? getUploadedFileUrl(req.file) : null;

    const message = await prisma.channelMessage.create({
      data: {
        text: text || null,
        type: type || (req.file ? "file" : "text"),
        fileUrl,
        fileName: req.file?.originalname || null,
        channelId: req.params.id,
      },
    });
    // Push delivery is best-effort: a notification provider outage must
    // never turn a successfully stored channel post into an apparent failure.
    try {
      const [followers, creator] = await Promise.all([
        prisma.channelFollower.findMany({
          where: { channelId: req.params.id, userId: { not: req.userId! } },
          select: { userId: true },
        }),
        prisma.user.findUnique({ where: { id: req.userId! }, select: { username: true, avatar: true } }),
      ]);
      const preview = (typeof text === "string" && text.trim())
        ? text.trim().slice(0, 180)
        : req.file ? (type === "video" ? "Shared a video" : "Shared a file") : "New channel post";
      void Promise.allSettled(followers.map(({ userId }) =>
        sendPushNotification(
          userId,
          channel.name || "Flopram channel",
          `${creator?.username || "A channel"}: ${preview}`,
          undefined,
          creator?.avatar || channel.avatar || undefined,
          { type: "post", senderName: creator?.username || "Channel", priority: "high", url: "/" }
        )
      ));
    } catch (pushError) {
      console.warn("Channel post was saved, but follower notifications could not be queued:", pushError);
    }
    res.status(201).json(message);
  } catch (err) {
    console.error("Failed to post message:", err);
    res.status(500).json({ error: "Failed to post message" });
  }
});

router.get("/:id/messages", authenticate, async (req: AuthRequest, res) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = 50;

    const messages = await prisma.channelMessage.findMany({
      where: { channelId: req.params.id },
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

router.put("/:channelId/messages/:messageId/react", authenticate, async (req: AuthRequest, res) => {
  try {
    const { emoji } = req.body;
    if (!emoji) return res.status(400).json({ error: "emoji required" });

    const message = await prisma.channelMessage.findUnique({
      where: { id: req.params.messageId },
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
      where: { id: req.params.messageId },
      data: { reactions: JSON.stringify(reactions) },
    });
    res.json(updated);
  } catch (err) {
    console.error("Failed to react:", err);
    res.status(500).json({ error: "Failed to react" });
  }
});

router.delete("/:channelId/messages/:messageId", authenticate, async (req: AuthRequest, res) => {
  try {
    const channel = await prisma.channel.findUnique({ where: { id: req.params.channelId } });
    if (!channel) return res.status(404).json({ error: "Channel not found" });
    if (channel.creatorId !== req.userId) {
      return res.status(403).json({ error: "Only creator can delete messages" });
    }

    await prisma.channelMessage.delete({ where: { id: req.params.messageId } });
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
