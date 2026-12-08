import express from "express";
import { createServer } from "http";
import cors from "cors";
import dotenv from "dotenv";
import { uploadDir } from "./middleware/upload";
import { isAllowedOrigin } from "./lib/allowedOrigin";
import { PrismaClient } from "@prisma/client";
import { setupSocket, deliverMessageNotification, emitToUser, isUserOnline } from "./sockets";
import authRoutes from "./routes/auth";
import deviceRoutes from "./routes/devices";
import chatRoutes from "./routes/chats";
import messageRoutes from "./routes/messages";
import statusRoutes from "./routes/statuses";
import aiRoutes from "./routes/ai";
import groupStatusRoutes from "./routes/groupStatuses";
import callRoutes from "./routes/calls";
import communityRoutes from "./routes/communities";
import channelRoutes, { cleanupOldChannelMessages } from "./routes/channels";
import paymentRoutes from "./routes/payments";
import adminRoutes from "./routes/admin";
import pushRoutes from "./routes/push";
import featureRoutes from "./routes/features";
import launchRoutes from "./routes/launch";
import catalogRoutes from "./routes/catalog";
import cartRoutes from "./routes/cart";
import orderRoutes from "./routes/order";
import orderPaymentRoutes from "./routes/orderPayments";
import bookingRoutes from "./routes/bookings";
import activityRoutes from "./routes/activity";
import notificationRoutes from "./routes/notifications";
import chatContextRoutes from "./routes/chatContext";
import paymentWebhookRoutes from "./routes/paymentWebhooks";
import e2eeRoutes from "./routes/e2ee";
import ghostRoutes from "./routes/ghost";
import ghostDarkRoutes from "./routes/ghost.dark";
import ephemeralRoutes from "./routes/ephemeral";
import honeypotRoutes from "./routes/honeypot";
import integrityRoutes from "./routes/integrity";
import localeRoutes from "./routes/locale";
import insightsRoutes from "./routes/insights";
import gamificationRoutes from "./routes/gamification";
import linkPreviewRoutes from "./routes/linkPreview";
import gifRoutes from "./routes/gif";
import reportRoutes from "./routes/reports";
import { apiLimiter } from "./middleware/rateLimit";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { authenticate, AuthRequest } from "./middleware/auth";

dotenv.config();

const prisma = new PrismaClient({
  log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
});
const app = express();
const isProd = process.env.NODE_ENV === "production";
// Trust Render's reverse proxy so express-rate-limit reads the real client IP
app.set("trust proxy", 1);
const httpServer = createServer(app);

// Native shells and allowed web origins live in lib/allowedOrigin.ts — the
// old inline regex never matched Capacitor's Android WebView origin
// (https://localhost), which made every APK fetch fail CORS.
app.use(cors({
  origin: (origin, callback) => {
    if (isAllowedOrigin(origin, process.env.CLIENT_URL)) {
      callback(null, true);
    } else {
      callback(null, false);
    }
  },
  credentials: true,
}));
app.use((req, res, next) => {
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=(self)");
  // HSTS only in production: on http://localhost it would brick local dev
  // in browsers that cache the header.
  if (isProd) {
    res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
  }
  next();
});
// Provider webhooks mount BEFORE the JSON parser: HMAC signatures verify
// against exact request bytes, and the router carries its own raw-body
// parser. Unmatched /api/payments/* requests fall through to the parsers
// and routers below untouched.
app.use("/api/payments", paymentWebhookRoutes);
app.use(express.json({ limit: "10mb" }));
app.use("/uploads", express.static(uploadDir));

app.use("/api", apiLimiter);

app.use("/api/auth", authRoutes);
app.use("/api/devices", deviceRoutes);
app.use("/api/chats", chatRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/statuses", statusRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/honeypot", honeypotRoutes); // 4.4.5 — imported at :37 but never mounted, so every honeypot request 404d.
app.use("/api/group-statuses", groupStatusRoutes);
app.use("/api/calls", callRoutes);
app.use("/api/communities", communityRoutes);
app.use("/api/channels", channelRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/push", pushRoutes);
app.use("/api/features", featureRoutes);
app.use("/api/launch", launchRoutes);
app.use("/api/catalog", catalogRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/orders", orderPaymentRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/activity", activityRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/chats", chatContextRoutes);
app.use("/api/e2ee", e2eeRoutes);
app.use("/api/ghost", ghostRoutes);
app.use("/api/ghost", ghostDarkRoutes);
app.use("/api/ephemeral", ephemeralRoutes);
app.use("/api/integrity", integrityRoutes);
app.use("/api/locale", localeRoutes);
app.use("/api/insights", insightsRoutes);
app.use("/api/gamification", gamificationRoutes);
app.use("/api/link-preview", linkPreviewRoutes);
app.use("/api/gif", gifRoutes);
app.use("/api/reports", reportRoutes);

app.get("/api/health", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ status: "ok" });
});

httpServer.on("upgrade", (req, socket) => {
  const url = req.url || "";
  if (!url.startsWith("/socket.io")) {
    socket.destroy();
  }
});

app.use(notFoundHandler);
app.use(errorHandler);

setupSocket(httpServer);

const PORT = Number(process.env.PORT) || 4000;
httpServer.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on port ${PORT}`);
});

setInterval(cleanupOldChannelMessages, 24 * 60 * 60 * 1000);
cleanupOldChannelMessages();

// Stage 12 money migration: converge legacy Float catalog prices into
// canonical integer minor units. Idempotent single statement — only rows
// still missing priceCents are touched, so reruns and restarts are safe.
// New/updated rows dual-write both columns at the API layer already.
async function backfillCatalogPriceCents() {
  try {
    const res: any = await prisma.$executeRaw`
      UPDATE "CatalogItem"
      SET "priceCents" = ROUND(("price" * 100))::int, "updatedAt" = NOW()
      WHERE "priceCents" IS NULL AND "price" IS NOT NULL`;
    if (res && Number(res) > 0) console.log(`Backfilled priceCents for ${res} catalog items`);
  } catch (err) {
    console.error("Catalog price backfill failed (will retry next boot):", err);
  }
}
backfillCatalogPriceCents();

async function cleanupDisappearingMessages() {
  try {
    const chatsWithExpiry = await prisma.chat.findMany({
      where: { disappearingMessagesDuration: { gt: 0 } },
      select: { id: true, disappearingMessagesDuration: true },
    });

    if (chatsWithExpiry.length === 0) return;

    const now = Date.now();
    const deletions = chatsWithExpiry.map((chat) => {
      const cutoff = new Date(now - (chat.disappearingMessagesDuration || 0) * 1000);
      return prisma.message.deleteMany({
        where: {
          chatId: chat.id,
          createdAt: { lt: cutoff },
          deletedForEveryone: false,
        },
      });
    });

    await Promise.all(deletions);
  } catch (err) {
    console.error("Disappearing messages cleanup failed:", err);
  }
}

setInterval(cleanupDisappearingMessages, 60 * 60 * 1000);
cleanupDisappearingMessages();

// 4.4.6 — scheduled-message worker, rewritten (audit §5). The old worker
// was non-transactional: a crash between message.create and
// scheduledMessage.update(sent:true) re-created the message on the next
// tick, delivery was silent (no socket emit, no notification, no
// deliveredTo), and orphaned rows (chat deleted — ScheduledMessage has no
// Chat FK) retried every minute forever.
//
// Now: (1) each due row is claimed atomically with a 5-minute lease
// (claimedAt) via updateMany — only the worker whose claim matches one
// row delivers it, so two Render instances can no longer double-send;
// a stale lease is reclaimed after 5 minutes. (2) The message row, the
// chat touch and sent:true commit in ONE transaction, so a crash can
// never leave a delivered message marked unsent. (3) Delivery reuses the
// REST-send path (messages.ts POST /): deliveredTo for recipients online
// now, receive-message fan-out, message-delivered acks to the sender,
// and deliverMessageNotification per recipient. (4) Orphans and
// non-members are permanent failures: marked failed with lastError.
// Transient failures release the lease and retry next tick, up to 5
// attempts, then are marked failed too.
const SCHEDULED_MAX_ATTEMPTS = 5;
const SCHEDULED_CLAIM_LEASE_MS = 5 * 60 * 1000;

async function deliverScheduledMessage(msg: any) {
  const chat = await prisma.chat.findUnique({
    where: { id: msg.chatId },
    select: {
      id: true,
      name: true,
      isGroup: true,
      members: { select: { userId: true, isMuted: true } },
    },
  });
  if (!chat) return { ok: false, permanent: true, error: "chat no longer exists" };
  if (!chat.members.some((m) => m.userId === msg.userId)) {
    return { ok: false, permanent: true, error: "sender is no longer a member of the chat" };
  }
  const otherMembers = chat.members.filter((m) => m.userId !== msg.userId);

  const mentionUsernames: string[] = [];
  if (msg.text) {
    const mentionRegex = /@(\w+)/g;
    let m;
    while ((m = mentionRegex.exec(msg.text)) !== null) mentionUsernames.push(m[1]);
  }
  let mentionedUserIds: string[] = [];
  if (mentionUsernames.length > 0) {
    const mentionedUsers = await prisma.user.findMany({
      where: { username: { in: mentionUsernames } },
      select: { id: true },
    });
    mentionedUserIds = mentionedUsers.map((u) => u.id);
  }

  const onlineRecipientIds = otherMembers
    .filter((recipient) => isUserOnline(recipient.userId))
    .map((recipient) => recipient.userId);

  // Atomic core: message + chat touch + sent:true commit together, so a
  // crash can never produce a delivered-but-unsent row (the double-send).
  // Socket emits and notifications happen after commit; losing those to
  // a crash is safe — the recipient still sees the message on next fetch
  // and a re-emit would fold by id on the client.
  const message = await prisma.$transaction(async (tx) => {
    const created = await tx.message.create({
      data: {
        chatId: msg.chatId,
        senderId: msg.userId,
        text: msg.text,
        type: msg.type,
        fileUrl: msg.fileUrl,
        fileName: msg.fileName,
        fileSize: msg.fileSize,
        mentions: mentionedUserIds.length > 0 ? JSON.stringify(mentionedUserIds) : null,
        deliveredTo: onlineRecipientIds.length > 0 ? JSON.stringify(onlineRecipientIds) : "[]",
      },
      include: {
        sender: { select: { id: true, username: true, avatar: true, isVerified: true } },
        replyTo: {
          select: { id: true, text: true, sender: { select: { id: true, username: true } } },
        },
      },
    });
    await tx.chat.update({ where: { id: msg.chatId }, data: { updatedAt: new Date() } });
    await tx.scheduledMessage.update({
      where: { id: msg.id },
      data: { sent: true, claimedAt: null },
    });
    return created;
  });

  emitToUser(msg.userId, "receive-message", message);
  for (const recipient of otherMembers) {
    emitToUser(recipient.userId, "receive-message", message);
    if (isUserOnline(recipient.userId)) {
      emitToUser(msg.userId, "message-delivered", {
        chatId: msg.chatId,
        messageId: message.id,
        recipientId: recipient.userId,
      });
    }
  }
  const isUrgent = /\b(urgent|emergency|asap|sos)\b/i.test(msg.text || "");
  await Promise.all(
    otherMembers.map((recipient) =>
      deliverMessageNotification({
        recipientId: recipient.userId,
        message,
        chatId: msg.chatId,
        chatName: chat.name || "Chat",
        isGroup: chat.isGroup,
        isMuted: recipient.isMuted,
        isMentioned: mentionedUserIds.includes(recipient.userId),
        isUrgent,
      }).catch(() => {})
    )
  );
  return { ok: true };
}

async function processScheduledMessages() {
  try {
    const now = new Date();
    const leaseCutoff = new Date(now.getTime() - SCHEDULED_CLAIM_LEASE_MS);
    const due = await prisma.scheduledMessage.findMany({
      where: {
        sent: false,
        failed: false,
        scheduleAt: { lte: now },
        OR: [{ claimedAt: null }, { claimedAt: { lt: leaseCutoff } }],
      },
      orderBy: { scheduleAt: "asc" },
      take: 50,
    });
    for (const msg of due) {
      // Atomic claim: exactly one worker (or tick) wins the row.
      const claimed = await prisma.scheduledMessage.updateMany({
        where: {
          id: msg.id,
          sent: false,
          failed: false,
          OR: [{ claimedAt: null }, { claimedAt: { lt: leaseCutoff } }],
        },
        data: { claimedAt: now, attempts: { increment: 1 } },
      });
      if (claimed.count !== 1) continue;
      const fresh = await prisma.scheduledMessage.findUnique({ where: { id: msg.id } });
      if (!fresh) continue;
      try {
        const result: any = await deliverScheduledMessage(fresh);
        if (result.ok) continue; // sent:true was set inside the transaction
        if (result.permanent || fresh.attempts >= SCHEDULED_MAX_ATTEMPTS) {
          await prisma.scheduledMessage.update({
            where: { id: msg.id },
            data: { failed: true, claimedAt: null, lastError: result.error || "max delivery attempts reached" },
          });
        } else {
          // Transient failure: release the lease, retry next tick.
          await prisma.scheduledMessage.update({
            where: { id: msg.id },
            data: { claimedAt: null, lastError: result.error || "delivery failed" },
          });
        }
      } catch (e: any) {
        console.error("Failed to send scheduled message:", e);
        const failed = fresh.attempts >= SCHEDULED_MAX_ATTEMPTS;
        await prisma.scheduledMessage
          .update({
            where: { id: msg.id },
            data: failed
              ? { failed: true, claimedAt: null, lastError: String(e?.message || e) }
              : { claimedAt: null, lastError: String(e?.message || e) },
          })
          .catch(() => {});
      }
    }
  } catch (err) {
    console.error("Scheduled messages processing failed:", err);
  }
}

setInterval(processScheduledMessages, 60 * 1000);
processScheduledMessages();

async function cleanupSelfDestructMessages() {
  try {
    await prisma.message.deleteMany({ where: { selfDestructAt: { lte: new Date() } } });
  } catch (err) {
    console.error("Self-destruct cleanup failed:", err);
  }
}

setInterval(cleanupSelfDestructMessages, 60 * 1000);
cleanupSelfDestructMessages();

async function cleanupGhostRooms() {
  try {
    const res = await prisma.ghostRoom.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    if (res.count > 0) console.log(`🧹 Purged ${res.count} expired ghost chambers (no traces)`);
  } catch (err) {
    console.error("Ghost cleanup failed:", err);
  }
}

setInterval(cleanupGhostRooms, 60 * 60 * 1000);
cleanupGhostRooms();
