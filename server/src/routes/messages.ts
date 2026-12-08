import { Router, Response } from "express";
import { PrismaClient } from "@prisma/client";
import fs from "fs";
import { authenticate } from "../middleware/auth";
import { AuthRequest } from "../types/express";
import { getUploadedFileUrl, upload } from "../middleware/upload";
import { assertStorageQuota, getEffectiveTier, tierAtLeast } from "../middleware/subscription";
import { messageLimiter } from "../middleware/rateLimit";
import { deliverMessageNotification, emitToUser, getIO, isUserOnline } from "../sockets";
import { buildQuotedStatusSnapshot } from "../lib/quotedStatus";
import { z } from "zod";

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

    // Advanced filters (date / type / sender) are Premium+. Plain text
    // search stays free for everyone.
    if (dateFrom || dateTo || type || senderId) {
      const tier = await getEffectiveTier(req.userId!);
      if (!tierAtLeast(tier, "premium")) {
        return res.status(403).json({
          error: "Advanced search filters require Flopram Premium",
          upgrade: true,
          requiredTier: "premium",
          currentTier: tier,
        });
      }
    }

    const term = q?.trim();

    const filters: any[] = [
      { deletedForEveryone: false },
      { chat: { members: { some: { userId: req.userId } } } },
      { hiddenFor: { none: { userId: req.userId } } },
    ];

    if (term) filters.push({ text: { contains: term, mode: "insensitive" } });
    if (dateFrom) filters.push({ createdAt: { gte: new Date(dateFrom) } });
    if (dateTo) filters.push({ createdAt: { lte: new Date(dateTo) } });
    if (type) filters.push({ type });
    if (senderId) filters.push({ senderId });

    const chatMessages = await prisma.message.findMany({
      where: { AND: filters },
      include: {
        sender: { select: { id: true, username: true, avatar: true, isVerified: true } },
        chat: {
          select: { id: true, name: true, isGroup: true, avatar: true,
            members: { select: { user: { select: { id: true, username: true, avatar: true, isVerified: true } } } },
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
      { chatId: req.params.chatId },
      { chat: { members: { some: { userId: req.userId } } } },
      { deletedForEveryone: false },
      // Per-user hides must not surface in this user's message list even
      // after a full refetch.
      { hiddenFor: { none: { userId: req.userId } } },
    ];

    if (q) filters.push({ text: { contains: q, mode: "insensitive" } });
    if (dateFrom) filters.push({ createdAt: { gte: new Date(dateFrom) } });
    if (dateTo) filters.push({ createdAt: { lte: new Date(dateTo) } });
    if (type) filters.push({ type });
    if (senderId) filters.push({ senderId });

    const messages = await prisma.message.findMany({
      where: { AND: filters },
      include: {
        sender: { select: { id: true, username: true, avatar: true, isVerified: true } },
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
      where: {
        userId: req.params.userId,
        message: {
          deletedForEveryone: false,
          hiddenFor: { none: { userId: req.userId } },
        },
      },
      include: {
        message: {
          include: {
            sender: { select: { id: true, username: true, avatar: true, isVerified: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return res.json(starred.map((s) => s.message));
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/media/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const media = await prisma.message.findMany({
      where: {
        chatId: req.params.chatId,
        chat: { members: { some: { userId: req.userId } } },
        type: { in: ["image", "video", "audio"] },
        deletedForEveryone: false,
        hiddenFor: { none: { userId: req.userId } },
      },
      include: {
        sender: { select: { id: true, username: true, avatar: true, isVerified: true } },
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
        chatId: req.params.chatId,
        chat: { members: { some: { userId: req.userId } } },
        deletedForEveryone: false,
        hiddenFor: { none: { userId: req.userId } },
      },
      include: {
        sender: { select: { id: true, username: true, avatar: true, isVerified: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    const chat = await prisma.chat.findUnique({
      where: { id: req.params.chatId },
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
  messageLimiter,
  upload.single("file"),
  async (req: AuthRequest, res: Response) => {
    try {
      const { text, type, replyToId, quotedStatusId, locationData, contactData, viewOnce, voiceDuration, voiceWaveform, e2eEncrypted, ciphertext } = req.body;
      const chatId = req.params.chatId;

      const member = await prisma.chatMember.findFirst({
        where: { chatId, userId: req.userId },
      });
      if (!member) return res.status(403).json({ error: "Not a member" });

      // Free-tier 1 GB quota (Premium/Business unlimited). The file is
      // already on disk (multer) — remove it if the quota rejects.
      if (req.file) {
        try {
          await assertStorageQuota(req.userId!, req.file.size);
        } catch (q: any) {
          fs.unlink(req.file.path, () => {});
          return res.status(q?.status || 413).json(q?.body || { error: "Storage full" });
        }
      }

      const sender = await prisma.user.findUnique({ where: { id: req.userId! }, select: { blockedUsers: true } });
      const otherMembers = await prisma.chatMember.findMany({
        where: { chatId, userId: { not: req.userId } },
        select: { userId: true, isMuted: true },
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
      // WhatsApp-style status quote: the client sends the status id, we
      // snapshot it so the quote survives status deletion.
      if (quotedStatusId) {
        try {
          messageData.quotedStatus = await buildQuotedStatusSnapshot(prisma, quotedStatusId);
        } catch {}
      }
      if (locationData) messageData.locationData = locationData;
      if (contactData) messageData.contactData = contactData;
      if (viewOnce === "true" || viewOnce === true) messageData.viewOnce = true;
      if (voiceDuration) messageData.voiceDuration = parseInt(voiceDuration, 10);
      if (voiceWaveform) messageData.voiceWaveform = voiceWaveform;
      if (e2eEncrypted === "true" || e2eEncrypted === true) messageData.e2eEncrypted = true;
      if (ciphertext) messageData.ciphertext = ciphertext;

      if (req.file) {
        messageData.fileUrl = getUploadedFileUrl(req.file);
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
        sender: { select: { id: true, username: true, avatar: true, isVerified: true } },
        replyTo: {
          select: { id: true, text: true, sender: { select: { id: true, username: true } } },
        },
        forwardedFrom: { select: { id: true, username: true } },
        _count: { select: { starredBy: true } },
      },
      });

      await prisma.chat.update({ where: { id: chatId }, data: { updatedAt: new Date() } });

      const onlineRecipientIds = otherMembers
        .filter((recipient) => isUserOnline(recipient.userId))
        .map((recipient) => recipient.userId);
      if (onlineRecipientIds.length > 0) {
        const deliveredMessage = await prisma.message.update({
          where: { id: message.id },
          data: { deliveredTo: JSON.stringify(onlineRecipientIds) },
        });
        Object.assign(message, deliveredMessage);
      }

      // Realtime fan-out for REST sends. Attachments, voice notes, view-once
      // media and socket-failure fallbacks all travel this route, so without
      // this the recipient only saw them after a reload. Membership was
      // verified above; otherMembers is the already-loaded recipient list.
      //
      // The sender is included on purpose: the socket path emits to the whole
      // chat room (sockets/index.ts), which includes the sender's sockets, so
      // a second device signed into the same account must see REST-sent media
      // live as well. No duplicate row appears on the originating device —
      // useChat.addMessage folds the echo into the row it already has by id.
      emitToUser(req.userId!, "receive-message", message);
      for (const recipient of otherMembers) {
        emitToUser(recipient.userId, "receive-message", message);
        if (isUserOnline(recipient.userId)) {
          emitToUser(req.userId!, "message-delivered", {
            chatId,
            messageId: message.id,
            recipientId: recipient.userId,
          });
        }
      }

      // Notifications are not a client-only concern. Without this, an
      // attachment or a queued-message retry that uses REST never wakes an
      // offline recipient, even though the same text sent over Socket.IO does.
      const chatMeta = await prisma.chat.findUnique({
        where: { id: chatId },
        select: { name: true, isGroup: true },
      });
      const mentionedUserIds: string[] = (() => {
        try {
          const parsed = JSON.parse(message.mentions || "[]");
          return Array.isArray(parsed) ? parsed.filter((id: unknown): id is string => typeof id === "string") : [];
        } catch {
          return [];
        }
      })();
      const isUrgent = /\b(urgent|emergency|asap|sos)\b/i.test(text || "");
      await Promise.all(
        otherMembers.map((recipient) =>
          deliverMessageNotification({
            recipientId: recipient.userId,
            message,
            chatId,
            chatName: chatMeta?.name || "Chat",
            isGroup: chatMeta?.isGroup,
            isMuted: recipient.isMuted,
            isMentioned: mentionedUserIds.includes(recipient.userId),
            isUrgent,
          }).catch(() => {})
        )
      );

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
      where: { id: req.params.id, chat: { members: { some: { userId: req.userId } } } },
    });
    if (!message) return res.status(404).json({ error: "Message not found" });

    const reactions = message.reactions ? JSON.parse(message.reactions) : {};
    if (reactions[req.userId!] === emoji) {
      delete reactions[req.userId!];
    } else {
      reactions[req.userId!] = emoji;
    }

    const updated = await prisma.message.update({
      where: { id: req.params.id },
      data: { reactions: JSON.stringify(reactions) },
      include: {
        sender: { select: { id: true, username: true, avatar: true, isVerified: true } },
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

    const message = await prisma.message.findUnique({ where: { id: req.params.id } });
    if (!message) return res.status(404).json({ error: "Message not found" });
    if (message.senderId !== req.userId) return res.status(403).json({ error: "Only sender can edit" });

    const EDIT_WINDOW_MS = 5 * 60 * 1000;
    if (Date.now() - new Date(message.createdAt).getTime() > EDIT_WINDOW_MS) {
      return res.status(400).json({ error: "Edit window has expired (5 minutes)", code: "EDIT_WINDOW_EXPIRED" });
    }

    const oldHistory = message.editHistory ? JSON.parse(message.editHistory) : [];
    oldHistory.push({ text: message.text, editedAt: new Date().toISOString() });

    const updated = await prisma.message.update({
      where: { id: req.params.id },
      data: { text: text.trim(), editHistory: JSON.stringify(oldHistory), editCount: { increment: 1 } },
      include: {
        sender: { select: { id: true, username: true, avatar: true, isVerified: true } },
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
      where: { id: req.params.id },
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
    if (mode !== "everyone" && mode !== "me") {
      return res.status(400).json({ error: "mode must be 'everyone' or 'me'" });
    }

    const message = await prisma.message.findUnique({
      where: { id: req.params.id },
      include: { sender: { select: { id: true, username: true, avatar: true, isVerified: true } } },
    });
    if (!message) return res.status(404).json({ error: "Message not found" });

    if (mode === "everyone") {
      if (message.senderId !== req.userId) {
        return res.status(403).json({ error: "Only sender can delete for everyone" });
      }
      const updated = await prisma.message.update({
        where: { id: req.params.id },
        data: { deletedForEveryone: true, text: "This message was deleted", fileUrl: null, fileName: null, fileSize: null, type: "text" },
        include: {
          sender: { select: { id: true, username: true, avatar: true, isVerified: true } },
        },
      });
      getIO()?.to(message.chatId).emit("message-deleted", {
        chatId: message.chatId,
        messageId: message.id,
        message: updated,
      });
      return res.json(updated);
    } else {
      // Per-user hide ("Delete for me"): records this user's intent only and
      // never mutates the message itself, so other members still see it.
      // Idempotent via the MessageHide (userId, messageId) unique constraint.
      const member = await prisma.chatMember.findFirst({
        where: { chatId: message.chatId, userId: req.userId },
      });
      if (!member) {
        return res.status(403).json({ error: "You are not a member of this conversation" });
      }
      await prisma.messageHide.upsert({
        where: { userId_messageId: { userId: req.userId!, messageId: message.id } },
        update: {},
        create: { userId: req.userId!, messageId: message.id },
      });
      const hiddenMessage = { ...message, hiddenForMe: true };
      emitToUser(req.userId!, "message-deleted", {
        chatId: message.chatId,
        messageId: message.id,
        message: hiddenMessage,
        hiddenForMe: true,
      });
      return res.json({ ok: true, hiddenForMe: true, id: message.id });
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

    const original = await prisma.message.findUnique({ where: { id: req.params.id } });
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
          voiceDuration: original.voiceDuration,
          voiceWaveform: original.voiceWaveform,
        },
        include: {
          sender: { select: { id: true, username: true, avatar: true, isVerified: true } },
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
      where: { userId_messageId: { userId: req.userId!, messageId: req.params.id } },
    });
    if (existing) {
      await prisma.starredMessage.delete({ where: { id: existing.id } });
      return res.json({ starred: false });
    } else {
      await prisma.starredMessage.create({
        data: { userId: req.userId!, messageId: req.params.id },
      });
      return res.json({ starred: true });
    }
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/pin/:chatId/:messageId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const chat = await prisma.chat.findUnique({ where: { id: req.params.chatId } });
    if (!chat) return res.status(404).json({ error: "Chat not found" });

    const member = await prisma.chatMember.findFirst({ where: { chatId: req.params.chatId, userId: req.userId } });
    if (!member || member.role !== "admin") {
      return res.status(403).json({ error: "Only admins can pin messages" });
    }

    const isUnpin = req.params.messageId === "null";
    const updated = await prisma.chat.update({
      where: { id: req.params.chatId },
      data: { pinnedMessageId: isUnpin ? null : req.params.messageId },
      include: {
        pinnedMessage: {
          include: { sender: { select: { id: true, username: true, avatar: true, isVerified: true } } },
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
      where: { chatId: req.params.chatId, userId: req.userId },
    });
    if (!member) return res.status(403).json({ error: "Not a member" });
    await prisma.message.deleteMany({ where: { chatId: req.params.chatId } });
    return res.json({ cleared: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/mute/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { isMuted } = req.body;
    const updated = await prisma.chatMember.update({
      where: { userId_chatId: { userId: req.userId!, chatId: req.params.chatId } },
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
        chatId: req.params.chatId,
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
    const poll = await prisma.poll.findUnique({ where: { id: req.params.pollId } });
    if (!poll) return res.status(404).json({ error: "Poll not found" });

    await prisma.pollVote.upsert({
      where: { pollId_userId: { pollId: req.params.pollId, userId: req.userId! } },
      create: { pollId: req.params.pollId, userId: req.userId!, optionIndex },
      update: { optionIndex },
    });

    const updated = await prisma.poll.findUnique({
      where: { id: req.params.pollId },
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
      where: { chatId: req.params.chatId },
      include: { votes: { include: { user: { select: { id: true, username: true } } } } },
      orderBy: { createdAt: "desc" },
    });
    return res.json(polls);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/read/:chatId", authenticate, async (req: AuthRequest, res: Response) => {  try {
    const chatId = req.params.chatId;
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

// 4.4.6 — delivered counterpart of PUT /read/:chatId (audit §3.3).
// deliveredTo was send-time-online only and never backfilled, so a
// recipient who was offline at send time jumped from 1 tick straight to
// blue ticks on read. A client opening a chat calls this (or emits the
// socket "messages:delivered" event) to backfill delivery for messages
// sent while they were offline. Read receipts are untouched here.
router.put("/delivered/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const chatId = req.params.chatId;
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
      select: { id: true, senderId: true, deliveredTo: true },
    });

    const updatedIds: string[] = [];
    for (const msg of messages) {
      const deliveredTo = msg.deliveredTo ? JSON.parse(msg.deliveredTo) : [];
      if (!deliveredTo.includes(req.userId)) {
        deliveredTo.push(req.userId);
        await prisma.message.update({
          where: { id: msg.id },
          data: { deliveredTo: JSON.stringify(deliveredTo) },
        });
        updatedIds.push(msg.id);
        emitToUser(msg.senderId, "message-delivered", {
          chatId,
          messageId: msg.id,
          recipientId: req.userId,
        });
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
    const msg = await prisma.message.findUnique({ where: { id: req.params.id } });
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

// Scheduled messages
// 4.4.6 — 14-day max horizon + past-date rejection (audit §5). A schedule
// more than 14 days out or already in the past is a 400, on both this
// router and launch.ts. Past dates used to fire on the next worker tick;
// far-future dates could sit unnoticed for years.
const MAX_SCHEDULE_HORIZON_MS = 14 * 24 * 60 * 60 * 1000;
// Returns { at, error: null } on success, { at: null, error } on failure.
// (Single object type, not a discriminated union: the server tsconfig
// runs with strict:false, where union narrowing on `ok` does not apply.)
function validateScheduleAt(value: string): { at: Date | null; error: string | null } {
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return { at: null, error: "scheduleAt must be a valid date" };
  if (at.getTime() <= Date.now()) return { at: null, error: "scheduleAt must be in the future" };
  if (at.getTime() - Date.now() > MAX_SCHEDULE_HORIZON_MS) {
    return { at: null, error: "scheduleAt must be within 14 days" };
  }
  return { at, error: null };
}

const scheduledMessageSchema = z.object({
  chatId: z.string().uuid(),
  text: z.string().optional(),
  type: z.string().default("text"),
  fileUrl: z.string().optional(),
  fileName: z.string().optional(),
  fileSize: z.number().optional(),
  scheduleAt: z.string().datetime(),
}).superRefine((d, ctx) => {
  const check = validateScheduleAt(d.scheduleAt);
  if (check.error) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["scheduleAt"], message: check.error });
  }
});

router.post("/schedule", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const data = scheduledMessageSchema.parse(req.body);
    const chatId = data.chatId;
    
    const member = await prisma.chatMember.findFirst({
      where: { chatId, userId: req.userId },
    });
    if (!member) return res.status(403).json({ error: "Not a member" });

    const scheduled = await prisma.scheduledMessage.create({
      data: {
        userId: req.userId!,
        chatId,
        text: data.text,
        type: data.type,
        fileUrl: data.fileUrl,
        fileName: data.fileName,
        fileSize: data.fileSize,
        scheduleAt: new Date(data.scheduleAt),
      },
    });
    return res.status(201).json(scheduled);
  } catch (err: any) {
    return res.status(400).json({ error: err.message || "Invalid data" });
  }
});

router.get("/scheduled/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const member = await prisma.chatMember.findFirst({
      where: { chatId: req.params.chatId, userId: req.userId },
    });
    if (!member) return res.status(403).json({ error: "Not a member" });

    const scheduled = await prisma.scheduledMessage.findMany({
      where: { chatId: req.params.chatId, userId: req.userId },
      orderBy: { scheduleAt: "asc" },
    });
    return res.json(scheduled);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.delete("/schedule/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const scheduled = await prisma.scheduledMessage.findUnique({ where: { id: req.params.id } });
    if (!scheduled || scheduled.userId !== req.userId) return res.status(404).json({ error: "Not found" });
    await prisma.scheduledMessage.delete({ where: { id: req.params.id } });
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

// 4.4.6 — edit a pending scheduled message (new; previously edit meant
// delete + recreate with a new id). Owner only, unsent and unfailed only;
// the new time gets the same future / 14-day validation as create.
router.put("/schedule/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const scheduled = await prisma.scheduledMessage.findUnique({ where: { id: req.params.id } });
    if (!scheduled || scheduled.userId !== req.userId) return res.status(404).json({ error: "Not found" });
    if (scheduled.sent) return res.status(400).json({ error: "Message already sent" });
    if (scheduled.failed) return res.status(400).json({ error: "Message failed to send and cannot be edited" });

    const { text, type, fileUrl, fileName, fileSize, scheduleAt } = req.body || {};
    const data: any = {};
    if (text !== undefined) data.text = text;
    if (type !== undefined) data.type = type;
    if (fileUrl !== undefined) data.fileUrl = fileUrl;
    if (fileName !== undefined) data.fileName = fileName;
    if (fileSize !== undefined) data.fileSize = fileSize;
    if (scheduleAt !== undefined) {
      const check = validateScheduleAt(scheduleAt);
      if (check.error) return res.status(400).json({ error: check.error });
      data.scheduleAt = check.at;
    }
    const updated = await prisma.scheduledMessage.update({
      where: { id: req.params.id },
      data,
    });
    return res.json(updated);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

export default router;
