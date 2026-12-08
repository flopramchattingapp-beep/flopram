import { Server as HttpServer } from "http";
import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import { PrismaClient } from "@prisma/client";
import { sendPushNotification } from "../routes/push";
import { isChatMember } from "../lib/membership";
import { buildQuotedStatusSnapshot } from "../lib/quotedStatus";
import { isAllowedOrigin } from "../lib/allowedOrigin";

const prisma = new PrismaClient();

interface UserSocket {
  userId: string;
  socketId: string;
}

const onlineUsers = new Map<string, Set<string>>();

// Per-user socket send flood guard (REST sends already have messageLimiter).
// Sliding window: >40 messages/60s per user → excess dropped with an error.
const sendWindows = new Map<string, number[]>();
function sendAllowed(userId: string): boolean {
  const now = Date.now();
  const arr = (sendWindows.get(userId) || []).filter((t) => now - t < 60_000);
  if (arr.length >= 40) {
    sendWindows.set(userId, arr);
    return false;
  }
  arr.push(now);
  sendWindows.set(userId, arr);
  return true;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of sendWindows) {
    const f = v.filter((t) => now - t < 60_000);
    if (f.length) sendWindows.set(k, f);
    else sendWindows.delete(k);
  }
}, 60_000).unref?.();

let ioInstance: Server | null = null;

export const getIO = () => ioInstance;

export const emitToUser = (userId: string, event: string, payload: any) => {
  const sids = onlineUsers.get(userId);
  if (sids) sids.forEach((sid) => ioInstance?.to(sid).emit(event, payload));
};

export const isUserOnline = (userId: string): boolean =>
  Boolean(onlineUsers.get(userId)?.size);

const addOnlineUser = (userId: string, socketId: string) => {
  if (!onlineUsers.has(userId)) onlineUsers.set(userId, new Set());
  onlineUsers.get(userId)!.add(socketId);
};

// 4.4.6 — server-side ICE buffering. ICE candidates are useless if the
// peer is not connected yet (e.g. the callee's app is waking up); relaying
// them into the void was one cause of calls stuck on "connecting" after an
// answer. Candidates for an offline target are held in memory (max 50 per
// user, 60 s TTL) and flushed to the target's socket when it connects.
// In-memory only: a server restart drops buffered candidates, and the
// clients' own connect-timeout + ICE-restart paths are still the fallback.
type BufferedIce = { fromUserId: string; candidate: any; at: number };
const bufferedIce = new Map<string, BufferedIce[]>();
const flushBufferedIce = (userId: string) => {
  const held = bufferedIce.get(userId);
  if (!held || held.length === 0) return;
  bufferedIce.delete(userId);
  const now = Date.now();
  const fresh = held.filter((c) => now - c.at < 60_000);
  const sids = onlineUsers.get(userId);
  if (!sids || fresh.length === 0) return;
  fresh.forEach((c) =>
    sids.forEach((sid) =>
      ioInstance?.to(sid).emit("ice-candidate", { fromUserId: c.fromUserId, candidate: c.candidate })
    )
  );
};

type MessageNotificationInput = {
  recipientId: string;
  message: any;
  chatId: string;
  chatName?: string | null;
  isGroup?: boolean;
  isMuted?: boolean;
  isMentioned?: boolean;
  isUrgent?: boolean;
};

function mediaLabel(message: any): string {
  switch (message?.type) {
    case "image":
      return "Photo";
    case "video":
      return "Video";
    case "audio":
      return "Voice note";
    case "file":
      return "Attachment";
    default:
      return "Message";
  }
}

function notificationTitle(input: MessageNotificationInput): string {
  const senderName = input.message?.sender?.username || "Someone";
  const conversationName = (input.chatName || "").trim() || (input.isGroup ? "Group" : senderName);
  if (input.isUrgent) return `Urgent: ${input.isMentioned ? `${senderName} mentioned you` : conversationName}`;
  if (input.isMentioned) return `${senderName} mentioned you`;
  return input.isGroup ? conversationName : senderName;
}

/**
 * Single notification gate used by both transports. Online accounts receive
 * an in-socket notification (the native background service and any open app
 * sockets listen for it); offline accounts receive Web Push. Mute, DND and
 * mention/urgent overrides are enforced here so REST-created media cannot
 * bypass the rules the socket path already followed.
 */
export async function deliverMessageNotification(input: MessageNotificationInput): Promise<void> {
  if (input.isMuted && !input.isUrgent) return;
  if (!input.isUrgent && !input.isMentioned) {
    const recipient = await prisma.user
      .findUnique({ where: { id: input.recipientId }, select: { dndUntil: true } })
      .catch(() => null);
    if (recipient?.dndUntil && recipient.dndUntil > new Date()) return;
  }

  const payload = {
    chatId: input.chatId,
    message: input.message,
    chatName: input.chatName || "Chat",
    isGroup: !!input.isGroup,
    isMentioned: !!input.isMentioned,
    priority: input.isUrgent ? "high" : "normal",
  };
  const sids = onlineUsers.get(input.recipientId);
  if (sids && sids.size > 0) {
    sids.forEach((sid) => ioInstance?.to(sid).emit("notification", payload));
    return;
  }

  const title = notificationTitle(input);
  const body = input.message?.text || mediaLabel(input.message);
  void sendPushNotification(input.recipientId, title, body, input.chatId, undefined, {
    priority: input.isUrgent ? "high" : "normal",
    type: "message",
    ttlSeconds: input.isUrgent ? 60 : 60 * 60,
  });
}
const removeOnlineUser = (userId: string, socketId: string) => {
  const s = onlineUsers.get(userId);
  if (!s) return;
  s.delete(socketId);
  if (s.size === 0) onlineUsers.delete(userId);
};

const parseBlocked = (raw?: string | null): string[] => {
  try { return JSON.parse(raw || "[]"); } catch { return []; }
};

export const isBlockedBetween = async (aId: string, bId: string): Promise<boolean> => {
  if (!aId || !bId) return false;
  const users = await prisma.user.findMany({
    where: { id: { in: [aId, bId] } },
    select: { id: true, blockedUsers: true },
  });
  return users.some((u) => parseBlocked(u.blockedUsers).includes(u.id === aId ? bId : aId));
};

export const setupSocket = (httpServer: HttpServer) => {
  // Shared origin policy with REST (see lib/allowedOrigin.ts). The old inline
  // regex never matched Capacitor's Android WebView origin (https://localhost),
  // so the APK's socket handshake was always rejected.
  const io = new Server(httpServer, {
    cors: {
      origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
        if (isAllowedOrigin(origin, process.env.CLIENT_URL)) {
          callback(null, true);
        } else {
          callback(new Error("Not allowed by CORS"));
        }
      },
      methods: ["GET", "POST"],
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    const token = socket.handshake.auth.token || socket.handshake.query.token;
    if (!token) return next(new Error("Authentication required"));

    try {
      const secret = process.env.JWT_SECRET;
      if (!secret) return next(new Error("Server misconfigured"));
      const decoded = jwt.verify(token as string, secret, {
        algorithms: ["HS256"],
      }) as { userId: string; jti?: string };
      // Companion tokens are session-bound like REST: a revoked linked
      // device must not keep a live socket for up to 30 days.
      if (decoded.jti) {
        const session = await prisma.deviceSession
          .findUnique({ where: { id: decoded.jti }, select: { id: true, userId: true } })
          .catch(() => null);
        if (!session || session.userId !== decoded.userId) {
          return next(new Error("Linked device session revoked"));
        }
      }
      (socket as any).userId = decoded.userId;
      next();
    } catch {
      next(new Error("Invalid token"));
    }
  });

  // 4.4.6 — server-side ring timeout (audit §3.4.3). Ring timeout lived
  // only in the native client, so a caller whose app died mid-ring left
  // the callee ringing until the client gave up. Each call-user arms a
  // 45 s timer (matching the client's ring timeout); if the call is still
  // "missed" when it fires, the server ends it: "call-missed" +
  // "call-ended" to the callee, "call-ended" to the caller, and a missed-
  // call push if the callee is offline. Accept/decline/end-call clear it.
  // Timers are per-process, like the presence map — a second Render
  // instance would not see them.
  const RING_TIMEOUT_MS = 45_000;
  const ringTimers = new Map<string, NodeJS.Timeout>();
  const clearRingTimer = (callId: string | undefined | null) => {
    if (!callId) return;
    const timer = ringTimers.get(callId);
    if (timer) {
      clearTimeout(timer);
      ringTimers.delete(callId);
    }
  };
  const armRingTimer = (call: { id: string; callerId: string; calleeId: string; chatId: string; type: string; createdAt: Date }) => {
    clearRingTimer(call.id);
    const timer = setTimeout(async () => {
      ringTimers.delete(call.id);
      try {
        const current = await prisma.call.findUnique({ where: { id: call.id } });
        if (!current || current.status !== "missed") return;
        const caller = await prisma.user.findUnique({
          where: { id: call.callerId },
          select: { username: true, avatar: true },
        });
        const callerName = caller?.username || "Someone";
        const calleeSids = onlineUsers.get(call.calleeId);
        if (calleeSids && calleeSids.size > 0) {
          calleeSids.forEach((sid) => {
            io.to(sid).emit("call-missed", {
              callId: call.id,
              callerId: call.callerId,
              callerName,
              chatId: call.chatId,
              type: call.type,
              createdAt: call.createdAt,
            });
            io.to(sid).emit("call-ended", { userId: call.callerId, missed: true });
          });
        } else {
          void sendPushNotification(
            call.calleeId,
            `Missed call from ${callerName}`,
            call.type === "video" ? "Missed video call" : "Missed voice call",
            call.chatId,
            caller?.avatar || undefined,
            { type: "call", priority: "high", ttlSeconds: 3600, callId: call.id }
          );
        }
        const callerSids = onlineUsers.get(call.callerId);
        if (callerSids) callerSids.forEach((sid) => io.to(sid).emit("call-ended", { userId: call.calleeId }));
      } catch (err) {
        console.error("Ring timeout failed:", err);
      }
    }, RING_TIMEOUT_MS);
    timer.unref?.();
    ringTimers.set(call.id, timer);
  };

  io.on("connection", async (socket) => {
    const userId = (socket as any).userId;
    addOnlineUser(userId, socket.id);
    // Flush any ICE candidates buffered while this user was offline.
    flushBufferedIce(userId);

    const connUser = await prisma.user.findUnique({ where: { id: userId }, select: { isAdmin: true } }).catch(() => null);
    const isStealthAdmin = !!connUser?.isAdmin;

    if (!isStealthAdmin) {
      await prisma.user.update({ where: { id: userId }, data: { online: true } }).catch(() => {});
    }
    await prisma.deviceSession.upsert({
      where: { id: `${userId}:web` },
      create: { id: `${userId}:web`, userId, device: "web", browser: "browser", lastActive: new Date() },
      update: { lastActive: new Date() },
    }).catch(() => {});

    if (!isStealthAdmin) socket.broadcast.emit("user-online", { userId });

    const userChats = await prisma.chatMember.findMany({
      where: { userId },
      select: { chatId: true },
    });
    userChats.forEach((chat) => socket.join(chat.chatId));

    socket.on("join-chat", (chatId: string) => {
      // Membership gate: joining an arbitrary room would let any
      // authenticated socket eavesdrop on that conversation's events.
      isChatMember(prisma, chatId, userId)
        .then((ok) => {
          if (ok) socket.join(chatId);
        })
        .catch(() => {});
    });

    socket.on("send-message", async (data: {
      chatId: string;
      text: string;
      type?: string;
      fileUrl?: string;
      fileName?: string;
      fileSize?: number;
      duration?: number;
      replyToId?: string;
      quotedStatusId?: string;
      locationData?: string;
      contactData?: string;
      },
      ack?: (res: { ok: boolean; message?: any; error?: string }) => void) => {
      const fail = (error: string) => {
        socket.emit("message-error", { error, chatId: data.chatId });
        try { ack?.({ ok: false, error }); } catch {}
      };
      if (!sendAllowed(userId)) {
        return fail("You're sending too fast. Slow down a little.");
      }
      try {
        const chatRecord = await prisma.chat.findUnique({
          where: { id: data.chatId },
          include: { members: { select: { userId: true } } },
        });
        if (!chatRecord) return fail("Chat not found");
        // Membership gate (mirrors REST POST /messages): never let a
        // non-member persist or broadcast into a conversation. Generic
        // message so outsiders learn nothing about the chat's existence.
        // Members were already loaded with the chat above — no extra query.
        if (!chatRecord.members.some((m) => m.userId === userId)) {
          return fail("Chat not found");
        }
        if (!chatRecord.isGroup) {
          const other = chatRecord.members.find((m) => m.userId !== userId);
          if (other && (await isBlockedBetween(userId, other.userId))) {
            return fail("You can no longer send messages to this contact.");
          }
        }
        const mentionUsernames: string[] = [];
        if (data.text) {
          const mentionRegex = /@(\w+)/g;
          let m;
          while ((m = mentionRegex.exec(data.text)) !== null) {
            mentionUsernames.push(m[1]);
          }
        }

        let mentionedUserIds: string[] = [];
        if (mentionUsernames.length > 0) {
          const mentionedUsers = await prisma.user.findMany({
            where: { username: { in: mentionUsernames }, isAdmin: false, isBanned: false },
            select: { id: true },
          });
          mentionedUserIds = mentionedUsers.map((u) => u.id);
        }

        const message = await prisma.message.create({
          data: {
            text: data.text,
            type: data.type || "text",
            fileUrl: data.fileUrl,
            fileName: data.fileName,
            fileSize: data.fileSize,
            duration: data.duration,
            replyToId: data.replyToId,
            quotedStatus: data.quotedStatusId
              ? await buildQuotedStatusSnapshot(prisma, data.quotedStatusId).catch(() => null)
              : undefined,
            locationData: data.locationData,
            contactData: data.contactData,
            senderId: userId,
            chatId: data.chatId,
            mentions: mentionedUserIds.length > 0 ? JSON.stringify(mentionedUserIds) : null,
          },
          include: {
            sender: { select: { id: true, username: true, avatar: true } },
            replyTo: {
              select: { id: true, text: true, sender: { select: { id: true, username: true } } },
            },
          },
        });

        await prisma.chat.update({
          where: { id: data.chatId },
          data: { updatedAt: new Date() },
        });

        io.to(data.chatId).emit("receive-message", message);
        try { ack?.({ ok: true, message }); } catch {}

        // Gamification: +2 XP, daily streak tracking
        prisma.user.findUnique({ where: { id: userId }, select: { lastActiveDay: true, streak: true } }).then((u) => {
          if (!u) return;
          const now = new Date();
          const today = now.toDateString();
          if (u.lastActiveDay && new Date(u.lastActiveDay).toDateString() === today) {
            return prisma.user.update({ where: { id: userId }, data: { xp: { increment: 2 } } }).catch(() => {});
          }
          const yesterday = new Date(now.getTime() - 86400000).toDateString();
          const streak = u.lastActiveDay && new Date(u.lastActiveDay).toDateString() === yesterday ? u.streak + 1 : 1;
          return prisma.user.update({ where: { id: userId }, data: { xp: { increment: 2 }, streak, lastActiveDay: now } }).catch(() => {});
        }).catch(() => {});

        const chat = await prisma.chat.findUnique({
          where: { id: data.chatId },
          select: { isGroup: true, name: true },
        });

        const members = await prisma.chatMember.findMany({
          where: { chatId: data.chatId, userId: { not: userId } },
          select: { userId: true, isMuted: true },
        });
        const deliveredTo = members.filter((recipient) => onlineUsers.get(recipient.userId)?.size)
          .map((recipient) => recipient.userId);
        if (deliveredTo.length > 0) {
          const deliveredMessage = await prisma.message.update({
            where: { id: message.id },
            data: { deliveredTo: JSON.stringify(deliveredTo) },
          });
          Object.assign(message, deliveredMessage);
        }
        // A connected recipient socket is the native/web delivery acknowledgement.
        // Read receipts remain a separate, explicit messages-read event.
        for (const recipient of members) {
          if (onlineUsers.get(recipient.userId)?.size) {
            emitToUser(userId, "message-delivered", {
              chatId: data.chatId,
              messageId: message.id,
              recipientId: recipient.userId,
            });
          }
        }
         const isUrgent = /\b(urgent|emergency|asap|sos)\b/i.test(message.text || "");
         for (const m of members) {
           await deliverMessageNotification({
             recipientId: m.userId,
             message,
             chatId: data.chatId,
             chatName: chat?.name || "Chat",
             isGroup: chat?.isGroup,
             isMuted: m.isMuted,
             isMentioned: mentionedUserIds.includes(m.userId),
             isUrgent,
           });
         }
      } catch (err) {
        fail("Failed to send message");
      }
    });

    socket.on("mood-sync", async (data: { chatId: string; mood: string }) => {
      const MOODS = ["study", "party", "chill", "focus", "love", "gaming", "movie", "coffee"];
      if (!MOODS.includes(data.mood)) return;
      const member = await prisma.chatMember.findFirst({ where: { chatId: data.chatId, userId } });
      if (!member) return;
      await prisma.chat.update({ where: { id: data.chatId }, data: { mood: data.mood } }).catch(() => {});
      io.to(data.chatId).emit("mood-sync", { chatId: data.chatId, mood: data.mood, by: userId, at: new Date().toISOString() });
    });

    socket.on("message:edit", async (data: { messageId: string; chatId: string; text: string }) => {      try {
        if (!data.text || !data.text.trim()) return;
        const message = await prisma.message.findUnique({ where: { id: data.messageId } });
        if (!message || message.senderId !== userId) return;

        const updated = await prisma.message.update({
          where: { id: data.messageId },
          data: { text: data.text.trim() },
          include: {
            sender: { select: { id: true, username: true, avatar: true } },
            replyTo: {
              select: { id: true, text: true, sender: { select: { id: true, username: true } } },
            },
          },
        });

        io.to(data.chatId).emit("message:edited", { chatId: data.chatId, message: { ...updated, edited: true } });
      } catch {}
    });

    const typingTimers = new Map<string, NodeJS.Timeout>();

    socket.on("typing:start", (data: { chatId: string; username?: string; isRecording?: boolean }) => {
      socket.to(data.chatId).emit("typing:start", {
        userId,
        username: data.username || "",
        chatId: data.chatId,
        isRecording: Boolean(data.isRecording),
      });

      const timerKey = data.chatId;
      if (typingTimers.has(timerKey)) {
        clearTimeout(typingTimers.get(timerKey)!);
      }
      typingTimers.set(timerKey, setTimeout(() => {
        socket.to(data.chatId).emit("typing:stop", {
          userId,
          chatId: data.chatId,
        });
        typingTimers.delete(timerKey);
      }, 3000));
    });

    socket.on("typing:stop", (data: { chatId: string }) => {
      const timerKey = data.chatId;
      if (typingTimers.has(timerKey)) {
        clearTimeout(typingTimers.get(timerKey)!);
        typingTimers.delete(timerKey);
      }
      socket.to(data.chatId).emit("typing:stop", {
        userId,
        chatId: data.chatId,
      });
    });

    socket.on("read-messages", async (data: { chatId: string; messageIds: string[] }) => {
      try {
        const chatMembers = await prisma.chatMember.findMany({
          where: { chatId: data.chatId },
          select: { userId: true },
        });

        const userMessages = await prisma.message.findMany({
          where: { id: { in: data.messageIds }, chatId: data.chatId },
        });

        for (const msg of userMessages) {
          const sender = await prisma.user.findUnique({
            where: { id: msg.senderId },
            select: { showReadReceipts: true },
          });
          if (!sender?.showReadReceipts) continue;

          const readBy = msg.readBy ? JSON.parse(msg.readBy) : [];
          if (!readBy.includes(userId)) {
            readBy.push(userId);
            await prisma.message.update({
              where: { id: msg.id },
              data: { readBy: JSON.stringify(readBy) },
            });
          }
        }

        io.to(data.chatId).emit("messages-read", {
          chatId: data.chatId,
          userId,
          messageIds: data.messageIds,
        });
      } catch {
        // silently fail
      }
    });

    socket.on("messages:read", async (data: { chatId: string }) => {
      try {
        const messages = await prisma.message.findMany({
          where: {
            chatId: data.chatId,
            senderId: { not: userId },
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
          if (!readBy.includes(userId)) {
            readBy.push(userId);
            await prisma.message.update({
              where: { id: msg.id },
              data: { readBy: JSON.stringify(readBy) },
            });
            updatedIds.push(msg.id);
          }
        }

        if (updatedIds.length > 0) {
          io.to(data.chatId).emit("messages:read:ack", {
            chatId: data.chatId,
            userId,
            messageIds: updatedIds,
          });
        }
      } catch {}
    });

    // 4.4.6 — per-message delivered ack (audit §3.3). A recipient opening
    // a chat emits this to backfill deliveredTo for messages sent while
    // they were offline; each sender gets a "message-delivered" event so
    // the tick moves 1 → 2 without waiting for a read. The REST twin is
    // PUT /api/messages/delivered/:chatId. Read receipts are untouched.
    socket.on("messages:delivered", async (data: { chatId: string; messageIds?: string[] }) => {
      try {
        if (!data?.chatId) return;
        const member = await prisma.chatMember.findFirst({ where: { chatId: data.chatId, userId } });
        if (!member) return;
        const messages = await prisma.message.findMany({
          where: {
            chatId: data.chatId,
            senderId: { not: userId },
            deletedForEveryone: false,
            ...(Array.isArray(data.messageIds) && data.messageIds.length > 0
              ? { id: { in: data.messageIds } }
              : {}),
          },
          select: { id: true, senderId: true, deliveredTo: true },
        });
        const updatedIds: string[] = [];
        for (const msg of messages) {
          const deliveredTo = msg.deliveredTo ? JSON.parse(msg.deliveredTo) : [];
          if (!deliveredTo.includes(userId)) {
            deliveredTo.push(userId);
            await prisma.message.update({
              where: { id: msg.id },
              data: { deliveredTo: JSON.stringify(deliveredTo) },
            });
            updatedIds.push(msg.id);
            emitToUser(msg.senderId, "message-delivered", {
              chatId: data.chatId,
              messageId: msg.id,
              recipientId: userId,
            });
          }
        }
        if (updatedIds.length > 0) {
          io.to(data.chatId).emit("messages:delivered:ack", {
            chatId: data.chatId,
            userId,
            messageIds: updatedIds,
          });
        }
      } catch {}
    });

    socket.on("delete-message", async (data: { chatId: string; messageId: string; mode: "everyone" | "me" }) => {
      const reject = (error: string) => {
        socket.emit("message-error", { error, chatId: data?.chatId });
      };
      try {
        if (
          !data ||
          typeof data.chatId !== "string" || !data.chatId ||
          typeof data.messageId !== "string" || !data.messageId ||
          (data.mode !== "everyone" && data.mode !== "me")
        ) {
          return reject("Invalid delete request");
        }
        const message = await prisma.message.findUnique({
          where: { id: data.messageId },
          include: { sender: { select: { id: true, username: true, avatar: true, isVerified: true } } },
        });
        if (!message) return reject("Message not found");
        // A messageId from another chat must never be mutated through this
        // chat's scope (chat/message mismatch = not found here).
        if (message.chatId !== data.chatId) return reject("Message not found");

        // Authorization mirrors the REST rules, using the JWT-backed socket
        // identity — client-supplied sender IDs are never trusted.
        if (data.mode === "everyone") {
          // REST DELETE ?mode=everyone: only the sender may delete for everyone.
          if (message.senderId !== userId) {
            return reject("Only the sender can delete this message for everyone");
          }
        } else {
          // Per-user deletion: the acting user must belong to the conversation.
          if (!(await isChatMember(prisma, data.chatId, userId))) {
            return reject("You are not a member of this conversation");
          }
          await prisma.messageHide.upsert({
            where: { userId_messageId: { userId, messageId: message.id } },
            update: {},
            create: { userId, messageId: message.id },
          });
          emitToUser(userId, "message-deleted", {
            chatId: data.chatId,
            messageId: data.messageId,
            message: { ...message, hiddenForMe: true },
            hiddenForMe: true,
          });
          return;
        }

        const updated = await prisma.message.update({
          where: { id: data.messageId },
          data: {
            deletedForEveryone: true,
            text: "This message was deleted",
            fileUrl: null,
            fileName: null,
            fileSize: null,
            type: "text",
          },
          include: {
            sender: { select: { id: true, username: true, avatar: true, isVerified: true } },
          },
        });

        io.to(data.chatId).emit("message-deleted", {
          chatId: data.chatId,
          messageId: data.messageId,
          message: updated,
        });
      } catch {
        reject("Failed to delete message");
      }
    });

    socket.on("pin-message", async (data: { chatId: string; messageId: string | null }) => {
      const reject = (error: string) => {
        socket.emit("message-error", { error, chatId: data?.chatId });
      };
      try {
        // Mirrors REST PUT /messages/pin/:chatId/:messageId: admin-only, and
        // the pinned message must belong to the chat being pinned for.
        if (
          !data ||
          typeof data.chatId !== "string" || !data.chatId ||
          !(data.messageId === null || (typeof data.messageId === "string" && data.messageId))
        ) {
          return reject("Invalid pin request");
        }
        const member = await prisma.chatMember.findFirst({ where: { chatId: data.chatId, userId } });
        if (!member || member.role !== "admin") {
          return reject("Only admins can pin messages");
        }
        if (data.messageId) {
          // Unpin (null) targets the chat itself and needs no message lookup.
          const message = await prisma.message.findUnique({ where: { id: data.messageId } });
          if (!message || message.chatId !== data.chatId) return reject("Message not found");
        }

        await prisma.chat.update({
          where: { id: data.chatId },
          data: { pinnedMessageId: data.messageId },
        });

        io.to(data.chatId).emit("message-pinned", {
          chatId: data.chatId,
          messageId: data.messageId,
        });
      } catch {}
    });

    socket.on("poll-created", async (data: { chatId: string; poll: any }) => {
      io.to(data.chatId).emit("poll-created", {
        chatId: data.chatId,
        poll: data.poll,
      });
    });

    socket.on("poll-voted", async (data: { chatId: string; pollId: string; poll: any }) => {
      io.to(data.chatId).emit("poll-voted", {
        chatId: data.chatId,
        pollId: data.pollId,
        poll: data.poll,
      });
    });

    socket.on("call-user", async (data: {
      chatId: string;
      calleeId: string;
      type: "voice" | "video";
      signalData: any;
    }) => {
      try {
        if (await isBlockedBetween(userId, data.calleeId)) {
          return socket.emit("call-error", { error: "You can no longer call this contact." });
        }
        const callerUser = await prisma.user.findUnique({ where: { id: userId }, select: { username: true, avatar: true } });
        const call = await prisma.call.create({
          data: {
            callerId: userId,
            calleeId: data.calleeId,
            chatId: data.chatId,
            type: data.type,
            status: "missed",
          },
        });
        (socket as any).activeCallId = call.id;
        armRingTimer(call);

        const calleeSids = onlineUsers.get(data.calleeId);
        if (calleeSids) {
          calleeSids.forEach((sid) =>
            io.to(sid).emit("incoming-call", {
              callerId: userId,
              callerName: callerUser?.username || "Unknown",
              callerAvatar: callerUser?.avatar || null,
              chatId: data.chatId,
              type: data.type,
              signalData: data.signalData,
              callId: call.id,
            })
          );
        } else {
          socket.emit("call-unavailable", { calleeId: data.calleeId, chatId: data.chatId, callId: call.id });
          // Nobody is connected to receive the WebRTC signalling, so the call
          // can only be recorded as missed. Tell the callee rather than
          // silently dropping it. This is a missed-call alert, not an
          // "answer this now" notification.
          void sendPushNotification(
            data.calleeId,
            `Missed call from ${callerUser?.username || "someone"}`,
            data.type === "video" ? "Missed video call" : "Missed voice call",
            data.chatId,
            callerUser?.avatar || undefined,
            { type: "call", priority: "high", ttlSeconds: 3600, callId: call.id }
          );
        }
      } catch (err) {
        console.error("Failed to create call record:", err);
        socket.emit("call-error", { error: "Could not place the call. Try again." });
      }
    });

    socket.on("accept-call", async (data: {
      chatId: string;
      callerId: string;
      signalData: any;
      callId?: string;
    }) => {
      try {
        // 4.4.6 — the old fallback lookup (callerId + calleeId + "missed",
        // no chatId) could mark the WRONG call answered when the same
        // caller had several missed calls. Prefer an explicit callId,
        // then filter by chatId when one is supplied.
        let answeredCallId: string | undefined = (socket as any).activeCallId;
        if (!answeredCallId && data.callId) {
          const byId = await prisma.call.findUnique({ where: { id: data.callId } });
          if (byId && byId.calleeId === userId && byId.status === "missed") {
            answeredCallId = byId.id;
          }
        }
        if (!answeredCallId) {
          const existingCall = await prisma.call.findFirst({
            where: {
              callerId: data.callerId,
              calleeId: userId,
              status: "missed",
              ...(data.chatId ? { chatId: data.chatId } : {}),
            },
            orderBy: { createdAt: "desc" },
          });
          if (existingCall) answeredCallId = existingCall.id;
        }
        // 4.4.6 — accept-call ack. Previously the callee got no
        // confirmation the answer reached the caller: if the caller had
        // gone offline, the answer was silently dropped and the callee sat
        // on "Answered · connecting audio…" until the 30 s timeout. Now:
        // caller offline → the callee gets "call-accepted-failed" and the
        // call is NOT marked answered; caller online → the callee gets
        // "call-accepted-ack" (with callId) so it can retry if the ack
        // never arrives.
        const callerSids = onlineUsers.get(data.callerId);
        if (!callerSids || callerSids.size === 0) {
          socket.emit("call-accepted-failed", {
            callId: answeredCallId,
            chatId: data.chatId,
            error: "The caller is no longer online. Try again.",
          });
          return;
        }
        if (answeredCallId) {
          await prisma.call.update({
            where: { id: answeredCallId },
            data: { status: "answered" },
          });
          (socket as any).activeCallId = answeredCallId;
          clearRingTimer(answeredCallId);
        }

        callerSids.forEach((sid) =>
          io.to(sid).emit("call-accepted", {
            calleeId: userId,
            signalData: data.signalData,
          })
        );
        socket.emit("call-accepted-ack", { callId: answeredCallId, chatId: data.chatId });
      } catch (err) {
        console.error("Failed to update call record:", err);
      }
    });

    socket.on("decline-call", async (data: { chatId: string; callerId: string; callId?: string }) => {
      try {
        // The callee may decline from a notification while the app UI is not
        // open. Mark the call declined rather than missed so the caller does
        // not then receive a contradictory missed-call alert.
        const existingCall = data.callId
          ? await prisma.call.findUnique({ where: { id: data.callId } })
          : await prisma.call.findFirst({
              where: { callerId: data.callerId, calleeId: userId, status: "missed" },
              orderBy: { createdAt: "desc" },
            });
        if (existingCall && existingCall.calleeId === userId) {
          await prisma.call.update({ where: { id: existingCall.id }, data: { status: "declined" } });
        }
        clearRingTimer(data.callId);
        clearRingTimer(existingCall?.id);

        const callerSids = onlineUsers.get(data.callerId);
        if (callerSids) {
          callerSids.forEach((sid) => io.to(sid).emit("call-ended", { userId, declined: true }));
        }
        socket.to(data.chatId).emit("call-ended", { userId, declined: true });
      } catch (err) {
        console.error("Failed to decline call:", err);
      }
    });

    socket.on("ice-candidate", (data: {
      targetUserId: string;
      candidate: any;
    }) => {
      const targetSids = onlineUsers.get(data.targetUserId);
      if (targetSids) {
        targetSids.forEach((sid) =>
          io.to(sid).emit("ice-candidate", {
            fromUserId: userId,
            candidate: data.candidate,
          })
        );
        return;
      }
      // 4.4.6 — target offline: buffer instead of dropping (see
      // flushBufferedIce; flushed when the target connects, 60 s TTL).
      const held = bufferedIce.get(data.targetUserId) ?? [];
      held.push({ fromUserId: userId, candidate: data.candidate, at: Date.now() });
      while (held.length > 50) held.shift();
      bufferedIce.set(data.targetUserId, held);
    });

    socket.on("end-call", async (data: { chatId: string; calleeId?: string; duration?: number }) => {
      let missedCall: any = null;
      try {
        const callId = (socket as any).activeCallId;
        clearRingTimer(callId);
        if (callId) {
          const existingCall = await prisma.call.findUnique({ where: { id: callId } });
          if (existingCall && existingCall.status === "missed") {
            // The caller hung up before the callee answered. Keep the record
            // missed, but tell the callee — otherwise a ringing phone simply
            // goes silent with no trace of the call.
            missedCall = existingCall;
          } else if (existingCall) {
            await prisma.call.update({
              where: { id: callId },
              data: { duration: data.duration || 0 },
            });
          }
          delete (socket as any).activeCallId;
        }
      } catch (err) {
        console.error("Failed to update call end:", err);
      }

      if (data.calleeId) {
        const calleeSids = onlineUsers.get(data.calleeId);
        if (calleeSids) calleeSids.forEach((sid) => io.to(sid).emit("call-ended", { userId }));
      }
      socket.to(data.chatId).emit("call-ended", { userId });

      if (missedCall) {
        try {
          const caller = await prisma.user.findUnique({
            where: { id: missedCall.callerId },
            select: { username: true, avatar: true },
          });
          const callerName = caller?.username || "Someone";
          const calleeSids = onlineUsers.get(missedCall.calleeId);
          if (calleeSids && calleeSids.size > 0) {
            calleeSids.forEach((sid) =>
              io.to(sid).emit("call-missed", {
                callId: missedCall.id,
                callerId: missedCall.callerId,
                callerName,
                chatId: missedCall.chatId,
                type: missedCall.type,
                createdAt: missedCall.createdAt,
              })
            );
          } else {
            void sendPushNotification(
              missedCall.calleeId,
              `Missed call from ${callerName}`,
              missedCall.type === "video" ? "Missed video call" : "Missed voice call",
              missedCall.chatId,
              caller?.avatar || undefined,
              { type: "call", priority: "high", ttlSeconds: 3600, callId: missedCall.id }
            );
          }
        } catch (err) {
          console.error("Failed to notify missed call:", err);
        }
      }
    });

    const groupCallRoom = (chatId: string) => `group-call:${chatId}`;

    socket.on("join-group-call", async (data: { chatId: string; type: "voice" | "video" }) => {
      try {
        const membership = await prisma.chatMember.findFirst({
          where: { chatId: data.chatId, userId },
        });
        if (!membership) return socket.emit("call-error", { error: "You are not a member of this chat." });
        const me = await prisma.user.findUnique({ where: { id: userId }, select: { username: true, avatar: true } });

        const alreadyInRoom = await io.in(groupCallRoom(data.chatId)).fetchSockets();
        const isFreshCall = !alreadyInRoom.some((s) => (s as any).userId && (s as any).userId !== userId);
        socket.join(groupCallRoom(data.chatId));
        if (isFreshCall) {
          socket.to(data.chatId).emit("incoming-group-call", {
            chatId: data.chatId,
            type: data.type,
            startedBy: userId,
            username: me?.username || "Someone",
            avatar: me?.avatar || null,
          });
        }
        socket.to(groupCallRoom(data.chatId)).emit("group-call-peer-joined", {
          chatId: data.chatId,
          userId,
          username: me?.username || "Someone",
          avatar: me?.avatar || null,
          type: data.type,
        });

        const others = await io.in(groupCallRoom(data.chatId)).fetchSockets();
        const seen = new Set<string>();
        const peerIds: string[] = [];
        for (const s of others) {
          const uid = (s as any).userId as string | undefined;
          if (uid && uid !== userId && !seen.has(uid)) {
            seen.add(uid);
            peerIds.push(uid);
          }
        }
        const profiles = peerIds.length
          ? await prisma.user.findMany({
              where: { id: { in: peerIds } },
              select: { id: true, username: true, avatar: true },
            })
          : [];
        const byId = new Map(profiles.map((p) => [p.id, p]));
        const peers = peerIds.map((uid) => ({
          userId: uid,
          username: byId.get(uid)?.username || "Someone",
          avatar: byId.get(uid)?.avatar || null,
        }));
        socket.emit("group-call-peers", { chatId: data.chatId, peers });
      } catch (err) {
        console.error("Failed to join group call:", err);
        socket.emit("call-error", { error: "Could not join the group call. Try again." });
      }
    });

    socket.on("leave-group-call", (data: { chatId: string }) => {
      socket.leave(groupCallRoom(data.chatId));
      socket.to(groupCallRoom(data.chatId)).emit("group-call-peer-left", {
        chatId: data.chatId,
        userId,
      });
    });

    const relayToUser = (targetUserId: string, event: string, payload: any) => {
      const sids = onlineUsers.get(targetUserId);
      if (sids) sids.forEach((sid) => io.to(sid).emit(event, payload));
    };

    socket.on("group-offer", (data: { chatId: string; targetUserId: string; signalData: any; type: "voice" | "video" }) => {
      relayToUser(data.targetUserId, "group-offer", {
        chatId: data.chatId,
        fromUserId: userId,
        signalData: data.signalData,
        type: data.type,
      });
    });

    socket.on("group-answer", (data: { chatId: string; targetUserId: string; signalData: any }) => {
      relayToUser(data.targetUserId, "group-answer", {
        chatId: data.chatId,
        fromUserId: userId,
        signalData: data.signalData,
      });
    });

    socket.on("group-ice", (data: { chatId: string; targetUserId: string; candidate: any }) => {
      relayToUser(data.targetUserId, "group-ice", {
        chatId: data.chatId,
        fromUserId: userId,
        candidate: data.candidate,
      });
    });

    socket.on("group-updated", (data: { chatId: string; chat: any }) => {
      socket.to(data.chatId).emit("group-updated", { chatId: data.chatId, chat: data.chat, updatedBy: userId });
    });

    socket.on("members-added", (data: { chatId: string; chat: any; addedUserIds: string[] }) => {
      for (const uid of data.addedUserIds) {
        const sids = onlineUsers.get(uid);
        if (sids) {
          sids.forEach((sid) => io.to(sid).emit("added-to-group", { chatId: data.chatId, chat: data.chat }));
        }
      }
      socket.to(data.chatId).emit("group-updated", { chatId: data.chatId, chat: data.chat, updatedBy: userId });
    });

    socket.on("members-removed", (data: { chatId: string; chat: any; removedUserIds: string[] }) => {
      for (const uid of data.removedUserIds) {
        const sids = onlineUsers.get(uid);
        if (sids) {
          sids.forEach((sid) => io.to(sid).emit("removed-from-group", { chatId: data.chatId }));
        }
      }
      socket.to(data.chatId).emit("group-updated", { chatId: data.chatId, chat: data.chat, updatedBy: userId });
    });

    socket.on("member-left", (data: { chatId: string; chat: any; deleted?: boolean }) => {
      if (data.deleted) {
        io.to(data.chatId).emit("group-deleted", { chatId: data.chatId });
      } else {
        socket.to(data.chatId).emit("group-updated", { chatId: data.chatId, chat: data.chat, updatedBy: userId });
      }
});
// --- MOOD SYNC EVENT ---
    socket.on("mood-sync", async (data: { roomId: string; mood: string }) => {
      try {
        const { roomId, mood } = data;
        const validMoods = ["chill", "study", "party", "focus", "love", "gaming", "movie", "coffee"];
        const moodEffects: Record<string, { background: string; music: string; emoji: string }> = {
          chill: { background: "#8B4513", music: "lofi", emoji: "ðŸ˜Œ" },
          study: { background: "#f0f4ff", music: "lofi", emoji: "ðŸ“š" },
          party: { background: "#ff00ff", music: "edm", emoji: "ðŸŽ‰" },
          focus: { background: "#2F4F4F", music: "classical", emoji: "ðŸŽ¯" },
          love: { background: "#FF1493", music: "romantic", emoji: "â¤ï¸" },
          gaming: { background: "#1a1a2e", music: "game", emoji: "ðŸŽ®" },
          movie: { background: "#000000", music: "cinematic", emoji: "ðŸŽ¬" },
          coffee: { background: "#6F4E37", music: "acoustic", emoji: "â˜•" },
        };
        if (!validMoods.includes(mood)) {
          return socket.emit("mood-sync-error", { error: "Invalid mood" });
        }
        const effect = moodEffects[mood] || moodEffects.chill;
        await prisma.chat.update({ where: { id: roomId }, data: { mood } }).catch(() => {});
        socket.to(roomId).emit("mood-sync", { userId, mood, effect, timestamp: new Date().toISOString() });
        socket.emit("mood-sync-confirm", { success: true, mood, effect });
      } catch (error) {
        console.error("Mood sync error:", error);
        socket.emit("mood-sync-error", { error: "Failed to sync mood" });
      }
    });

    // --- GHOST MESSAGE EVENT ---
    socket.on("ghost-message", async (data: { roomId: string; ghostToken: string; message: string }) => {
      try {
        const { roomId, ghostToken, message } = data;
        const room = await prisma.ghostRoom.findUnique({ where: { id: roomId }, include: { participants: true } });
        if (!room || room.expiresAt < new Date()) return socket.emit("ghost-error", { error: "Room inactive" });
        if (room.ghostCode !== ghostToken) return socket.emit("ghost-error", { error: "Invalid ghost token" });
        const me = await prisma.ghostParticipant.findUnique({ where: { roomId_userId: { roomId, userId } } });
        if (!me) return socket.emit("ghost-error", { error: "Not a participant" });
        const msg = await prisma.ghostMessage.create({ data: { roomId, senderId: userId, alias: me.alias, text: String(message).slice(0, 2000) } });
        io.to(roomId).emit("ghost-message", { id: msg.id, text: msg.text, alias: msg.alias, createdAt: msg.createdAt });
      } catch (error) {
        console.error("Ghost message error:", error);
        socket.emit("ghost-error", { error: "Failed to send ghost message" });
      }
    });

    // --- GHOST REVEAL EVENT ---
    socket.on("ghost-reveal", async (data: { roomId: string }) => {
      try {
        const { roomId } = data;
        const room = await prisma.ghostRoom.findUnique({ where: { id: roomId }, include: { participants: true } });
        if (!room || room.expiresAt < new Date()) return socket.emit("ghost-error", { error: "Room inactive" });
        if (!room.participants.some((p) => p.userId === userId)) return socket.emit("ghost-error", { error: "Not a participant" });
        await prisma.ghostRoom.update({ where: { id: room.id }, data: { revealed: true } });
        const users = await prisma.user.findMany({ where: { id: { in: room.participants.map((p) => p.userId) } }, select: { id: true, username: true, avatar: true } });
        const identities = users.map((u) => ({ ...u, alias: room.participants.find((p) => p.userId === u.id)?.alias }));
        io.to(roomId).emit("ghost-reveal", { revealed: true, identities });
      } catch (error) {
        console.error("Ghost reveal error:", error);
        socket.emit("ghost-error", { error: "Failed to reveal" });
      }
    });

    (socket as any).isStealthAdmin = isStealthAdmin;
    socket.on("disconnect", async () => {
      for (const room of socket.rooms) {
        if (room.startsWith("group-call:")) {
          socket.to(room).emit("group-call-peer-left", {
            chatId: room.slice("group-call:".length),
            userId,
          });
        }
      }
      removeOnlineUser(userId, socket.id);

      typingTimers.forEach((timer) => clearTimeout(timer));
      typingTimers.clear();

      const stillConnected = onlineUsers.has(userId);
      if (!stillConnected) {
        if (!(socket as any).isStealthAdmin) {
          await prisma.user.update({
            where: { id: userId },
            data: { online: false, lastSeen: new Date() },
          }).catch(() => {});
          socket.broadcast.emit("user-offline", { userId });
        }
      }
    });
  });

  ioInstance = io;
  return io;
};
