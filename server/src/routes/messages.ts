import { Router, Response } from "express";
import { Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate } from "../middleware/auth";
import { AuthRequest } from "../types/express";
import { upload } from "../middleware/upload";

const router = Router();
const prisma = new PrismaClient();

router.get("/search", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const q = req.query.q as string;
    const dateFrom = req.query.dateFrom as string | undefined;
    const dateTo = req.query.dateTo as string | undefined;
    const type = req.query.type as string | undefined;
    const senderId = req.query.senderId as string | undefined;

    if ((!q || q.trim().length < 2) && !dateFrom && !dateTo && !type && !senderId) {
      return res.json([]);
    }

    const term = q?.trim();

    const filters: any[] = [
      { deletedForEveryone: false },
      { chat: { members: { some: { userId: req.userId } } } },
    ];

    if (term) filters.push({ text: { contains: term, mode: "insensitive" } });
    if (dateFrom) filters.push({ createdAt: { gte: new Date(dateFrom) } });
    if (dateTo) filters.push({ createdAt: { lte: new Date(dateTo) } });
    if (type) filters.push({ type });
    if (senderId) filters.push({ senderId });

    const chatMessages = await prisma.message.findMany({
      where: { AND: filters },
      include: {
        sender: { select: { id: true, username: true, avatar: true } },
        chat: {
          select: { id: true, name: true, isGroup: true, avatar: true,
            members: { select: { user: { select: { id: true, username: true, avatar: true } } } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    const results = chatMessages.map((m) => ({
      id: m.id,
      text: m.text,
      type: m.type,
      sender: m.sender,
      chatId: m.chatId,
      chatName: m.chat.isGroup ? m.chat.name : m.chat.members.find((mem) => mem.user.id !== req.userId)?.user.username || "Unknown",
      chatAvatar: m.chat.isGroup ? m.chat.avatar : m.chat.members.find((mem) => mem.user.id !== req.userId)?.user.avatar,
      createdAt: m.createdAt,
    }));

    return res.json(results);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const q = req.query.q as string;
    const dateFrom = req.query.dateFrom as string | undefined;
    const dateTo = req.query.dateTo as string | undefined;
    const type = req.query.type as string | undefined;
    const senderId = req.query.senderId as string | undefined;

    const filters: any[] = [
      { chatId: (req.params.chatId as string) },
      { chat: { members: { some: { userId: req.userId } } } },
      { deletedForEveryone: false },
    ];

    if (q) filters.push({ text: { contains: q, mode: "insensitive" } });
    if (dateFrom) filters.push({ createdAt: { gte: new Date(dateFrom) } });
    if (dateTo) filters.push({ createdAt: { lte: new Date(dateTo) } });
    if (type) filters.push({ type });
    if (senderId) filters.push({ senderId });

    const messages = await prisma.message.findMany({
      where: { AND: filters },
      include: {
        sender: { select: { id: true, username: true, avatar: true } },
        replyTo: {
          select: { id: true, text: true, sender: { select: { id: true, username: true } } },
        },
      },
      orderBy: { createdAt: "asc" },
      take: q ? 200 : 100,
    });
    return res.json(messages);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/starred/:userId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const starred = await prisma.starredMessage.findMany({
      where: { userId: (userId as string) },
      include: {
        message: {
          include: {
            sender: { select: { id: true, username: true, avatar: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return res.json(starred.map((s) => s.messageId));
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/media/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const media = await prisma.message.findMany({
      where: {
        chatId: (chatId as string),
        chat: { members: { some: { userId: req.userId } } },
        type: { in: ["image", "video", "audio"] },
        deletedForEveryone: false,
      },
      include: {
        sender: { select: { id: true, username: true, avatar: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    return res.json(media);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/export/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const messages = await prisma.message.findMany({
      where: {
        chatId: (chatId as string),
        chat: { members: { some: { userId: req.userId } } },
        deletedForEveryone: false,
      },
      include: {
        sender: { select: { id: true, username: true, avatar: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    const chat = await prisma.chat.findUnique({
      where: { id: (chatId as string) },
      select: { name: true, isGroup: true },
    });

    res.setHeader("Content-Type", "application/json");
    res.setHeader("Content-Disposition", `attachment; filename="${chat?.name || "chat"}-export.json"`);
    return res.json({ chat, messages, exportedAt: new Date().toISOString() });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post(
  "/:chatId",
  authenticate,
  upload.single("file"),
  async (req: AuthRequest, res: Response) => {
    try {
      const { text, type, replyToId, locationData, contactData, viewOnce, voiceDuration, voiceWaveform, e2eEncrypted, ciphertext } = req.body;
      const chatId = (req.params.chatId as string);

      const member = await prisma.chatMember.findFirst({
        where: { chatId, userId: req.userId },
      });
      if (!member) return res.status(403).json({ error: "Not a member" });

      const sender = await prisma.user.findUnique({ where: { id: req.userId! }, select: { blockedUsers: true } });
      const otherMembers = await prisma.chatMember.findMany({
        where: { chatId, userId: { not: req.userId } },
        select: { userId: true },
      });
      for (const om of otherMembers) {
        const other = await prisma.user.findUnique({ where: { id: om.userId }, select: { blockedUsers: true } });
        if (other?.blockedUsers) {
          try {
            const blocked: string[] = JSON.parse(other.blockedUsers);
            if (blocked.includes(req.userId!)) {
              return res.status(403).json({ error: "You are blocked by this user" });
            }
          } catch {}
        }
      }
      if (sender?.blockedUsers) {
        try {
          const blocked: string[] = JSON.parse(sender.blockedUsers);
          for (const om of otherMembers) {
            if (blocked.includes(om.userId)) {
              return res.status(403).json({ error: "You have blocked this user" });
            }
          }
        } catch {}
      }

      const messageData: any = {
        text: text || "",
        type: type || "text",
        senderId: req.userId!,
        chatId,
      };

      if (replyToId) messageData.replyToId = replyToId;
      if (locationData) messageData.locationData = locationData;
      if (contactData) messageData.contactData = contactData;
      if (viewOnce === "true" || viewOnce === true) messageData.viewOnce = true;
      if (voiceDuration) messageData.voiceDuration = parseInt(voiceDuration, 10);
      if (voiceWaveform) messageData.voiceWaveform = voiceWaveform;
      if (e2eEncrypted === "true" || e2eEncrypted === true) messageData.e2eEncrypted = true;
      if (ciphertext) messageData.ciphertext = ciphertext;

      if (req.file) {
        messageData.fileUrl = `/uploads/${req.file.filename}`;
        messageData.fileName = req.file.originalname;
        messageData.fileSize = req.file.size;
        messageData.type = req.file.mimetype.startsWith("image/")
          ? "image"
          : req.file.mimetype.startsWith("video/")
          ? "video"
          : req.file.mimetype.startsWith("audio/")
          ? "audio"
          : "file";
      }

      if (text) {
        const mentionRegex = /@(\w+)/g;
        const mentionUsernames: string[] = [];
        let m;
        while ((m = mentionRegex.exec(text)) !== null) {
          mentionUsernames.push(m[1]);
        }
        if (mentionUsernames.length > 0) {
          const mentionedUsers = await prisma.user.findMany({
            where: { username: { in: mentionUsernames } },
            select: { id: true },
          });
          if (mentionedUsers.length > 0) {
            messageData.mentions = JSON.stringify(mentionedUsers.map((u) => u.id));
          }
        }
      }

      const message = await prisma.message.create({
        data: messageData,
      include: {
        sender: { select: { id: true, username: true, avatar: true } },
        replyTo: {
          select: { id: true, text: true, sender: { select: { id: true, username: true } } },
        },
        forwardedFrom: { select: { id: true, username: true } },
        _count: { select: { starredBy: true } },
      },
      });

      await prisma.chat.update({ where: { id: chatId }, data: { updatedAt: new Date() } });

      return res.status(201).json(message);
    } catch {
      return res.status(500).json({ error: "Server error" });
    }
  }
);

router.put("/:id/react", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { emoji } = req.body;
    const message = await prisma.message.findFirst({
      where: { id: (id as string), chat: { members: { some: { userId: req.userId } } } },
    });
    if (!message) return res.status(404).json({ error: "Message not found" });

    const reactions = message.reactions ? JSON.parse(message.reactions) : {};
    if (reactions[req.userId!] === emoji) {
      delete reactions[req.userId!];
    } else {
      reactions[req.userId!] = emoji;
    }

    const updated = await prisma.message.update({
      where: { id: (id as string) },
      data: { reactions: JSON.stringify(reactions) },
      include: {
        sender: { select: { id: true, username: true, avatar: true } },
        replyTo: {
          select: { id: true, text: true, sender: { select: { id: true, username: true } } },
        },
      },
    });

    return res.json(updated);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/:id/edit", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { text } = req.body;
    if (!text || !text.trim()) return res.status(400).json({ error: "Text is required" });

    const message = await prisma.message.findUnique({ where: { id: (id as string) } });
    if (!message) return res.status(404).json({ error: "Message not found" });
    if (message.senderId !== req.userId) return res.status(403).json({ error: "Only sender can edit" });

    const EDIT_WINDOW_MS = 5 * 60 * 1000;
    if (Date.now() - new Date(message.createdAt).getTime() > EDIT_WINDOW_MS) {
      return res.status(400).json({ error: "Edit window has expired (5 minutes)", code: "EDIT_WINDOW_EXPIRED" });
    }

    const oldHistory = message.editHistory ? JSON.parse(message.editHistory) : [];
    oldHistory.push({ text: message.text, editedAt: new Date().toISOString() });

    const updated = await prisma.message.update({
      where: { id: (id as string) },
      data: { text: text.trim(), editHistory: JSON.stringify(oldHistory), editCount: { increment: 1 } },
      include: {
        sender: { select: { id: true, username: true, avatar: true } },
        replyTo: {
          select: { id: true, text: true, sender: { select: { id: true, username: true } } },
        },
      },
    });

    return res.json({ ...updated, edited: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/:id/edit-history", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const message = await prisma.message.findUnique({
      where: { id: (id as string) },
      select: { senderId: true, chatId: true, editHistory: true, editCount: true },
    });
    if (!message) return res.status(404).json({ error: "Message not found" });
    const member = await prisma.chatMember.findFirst({ where: { chatId: message.chatId, userId: req.userId } });
    if (!member && !req.isAdmin) return res.status(403).json({ error: "Not authorized" });
    let history: any[] = [];
    try { history = message.editHistory ? JSON.parse(message.editHistory) : []; } catch {}
    return res.json({ editCount: message.editCount, history });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.delete("/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { mode } = req.query;
    const message = await prisma.message.findUnique({ where: { id: (id as string) } });
    if (!message) return res.status(404).json({ error: "Message not found" });

    if (mode === "everyone") {
      if (message.senderId !== req.userId) {
        return res.status(403).json({ error: "Only sender can delete for everyone" });
      }
      const updated = await prisma.message.update({
        where: { id: (id as string) },
        data: { deletedForEveryone: true, text: "This message was deleted", fileUrl: null, fileName: null, type: "text" },
        include: {
          sender: { select: { id: true, username: true, avatar: true } },
        },
      });
      return res.json(updated);
    } else {
      const updated = await prisma.message.update({
        where: { id: (id as string) },
        data: { deletedForEveryone: true, text: "This message was deleted", fileUrl: null, fileName: null, type: "text" },
        include: {
          sender: { select: { id: true, username: true, avatar: true } },
        },
      });
      return res.json(updated);
    }
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/forward/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { targetChatIds } = req.body;
    if (!Array.isArray(targetChatIds) || targetChatIds.length === 0) {
      return res.status(400).json({ error: "targetChatIds required" });
    }

    const original = await prisma.message.findUnique({ where: { id: (id as string) } });
    if (!original) return res.status(404).json({ error: "Message not found" });

    const forwarded: any[] = [];
    for (const chatId of targetChatIds) {
      const member = await prisma.chatMember.findFirst({ where: { chatId, userId: req.userId } });
      if (!member) continue;

      const msg = await prisma.message.create({
        data: {
          text: original.text,
          type: original.type,
          fileUrl: original.fileUrl,
          fileName: original.fileName,
          fileSize: original.fileSize,
          senderId: req.userId!,
          chatId,
          forwardedFromId: original.senderId,
        },
        include: {
          sender: { select: { id: true, username: true, avatar: true } },
        },
      });
      forwarded.push(msg);
    }

    return res.json(forwarded);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/:id/star", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const existing = await prisma.starredMessage.findUnique({
      where: { userId_messageId: { userId: req.userId!, messageId: (id as string) } },
    });
    if (existing) {
      await prisma.starredMessage.delete({ where: { id: existing.id } });
      return res.json({ starred: false });
    } else {
      await prisma.starredMessage.create({
        data: { userId: req.userId!, messageId: (req.params.id as string) },
      });
      return res.json({ starred: true });
    }
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/pin/:chatId/:messageId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const chat = await prisma.chat.findUnique({ where: { id: (chatId as string) } });
    if (!chat) return res.status(404).json({ error: "Chat not found" });

    const member = await prisma.chatMember.findFirst({ where: { chatId: (chatId as string), userId: req.userId } });
    if (!member || member.role !== "admin") {
      return res.status(403).json({ error: "Only admins can pin messages" });
    }

    const isUnpin = (req.params.messageId as string) === "null";
    const updated = await prisma.chat.update({
      where: { id: (chatId as string) },
      data: { pinnedMessageId: isUnpin ? null : (messageId as string) },
      include: {
        pinnedMessage: {
          include: { sender: { select: { id: true, username: true, avatar: true } } },
        },
      },
    });
    return res.json(updated);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.delete("/clear/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const member = await prisma.chatMember.findFirst({
      where: { chatId: (chatId as string), userId: req.userId },
    });
    if (!member) return res.status(403).json({ error: "Not a member" });
    await prisma.message.deleteMany({ where: { chatId: (chatId as string) } });
    return res.json({ cleared: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/mute/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { isMuted } = req.body;
    const updated = await prisma.chatMember.update({
      where: { userId_chatId: { userId: req.userId!, chatId: (chatId as string) } },
      data: { isMuted },
    });
    return res.json(updated);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/poll/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { question, options } = req.body;
    if (!question?.trim() || !Array.isArray(options) || options.length < 2) {
      return res.status(400).json({ error: "Question and at least 2 options required" });
    }
    const poll = await prisma.poll.create({
      data: {
        question: question.trim(),
        options: JSON.stringify(options),
        chatId: (req.params.chatId as string),
      },
      include: {
        votes: { include: { user: { select: { id: true, username: true } } } },
      },
    });
    return res.status(201).json(poll);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/poll/vote/:pollId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { optionIndex } = req.body;
    const poll = await prisma.poll.findUnique({ where: { id: (pollId as string) } });
    if (!poll) return res.status(404).json({ error: "Poll not found" });

    await prisma.pollVote.upsert({
      where: { pollId_userId: { pollId: (pollId as string), userId: req.userId! } },
      create: { pollId: (pollId as string), userId: req.userId!, optionIndex },
      update: { optionIndex },
    });

    const updated = await prisma.poll.findUnique({
      where: { id: (pollId as string) },
      include: { votes: { include: { user: { select: { id: true, username: true } } } } },
    });
    return res.json(updated);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/polls/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const polls = await prisma.poll.findMany({
      where: { chatId: (chatId as string) },
      include: { votes: { include: { user: { select: { id: true, username: true } } } } },
      orderBy: { createdAt: "desc" },
    });
    return res.json(polls);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/read/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const chatId = (req.params.chatId as string);
    const member = await prisma.chatMember.findFirst({
      where: { chatId, userId: req.userId },
    });
    if (!member) return res.status(403).json({ error: "Not a member" });

    const messages = await prisma.message.findMany({
      where: {
        chatId,
        senderId: { not: req.userId },
        deletedForEveryone: false,
      },
    });

    const updatedIds: string[] = [];
    for (const msg of messages) {
      const sender = await prisma.user.findUnique({
        where: { id: msg.senderId },
        select: { showReadReceipts: true },
      });
      if (!sender?.showReadReceipts) continue;

      const readBy = msg.readBy ? JSON.parse(msg.readBy) : [];
      if (!readBy.includes(req.userId)) {
        readBy.push(req.userId);
        await prisma.message.update({
          where: { id: msg.id },
          data: { readBy: JSON.stringify(readBy) },
        });
        updatedIds.push(msg.id);
      }
    }

    return res.json({ success: true, updatedIds });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

// Mark a view-once message as viewed
router.put("/:id/view-once", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const msg = await prisma.message.findUnique({ where: { id: (id as string) } });
    if (!msg) return res.status(404).json({ error: "Message not found" });
    if (!msg.viewOnce) return res.status(400).json({ error: "Not a view-once message" });

    if (msg.viewedBy.includes(req.userId)) {
      return res.json({ ok: true, alreadyViewed: true });
    }

    await prisma.message.update({
      where: { id: msg.id },
      data: {
        viewedBy: [...msg.viewedBy, req.userId],
        viewedAt: new Date(),
      },
    });

    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: "Server error" });
  }
});

export default router;
