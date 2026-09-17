import express from "express";
import { createServer } from "http";
import cors from "cors";
import dotenv from "dotenv";
import { uploadDir } from "./middleware/upload";
import { PrismaClient } from "@prisma/client";
import { setupSocket } from "./sockets";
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
import { apiLimiter } from "./middleware/rateLimit";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { authenticate, AuthRequest } from "./middleware/auth";

dotenv.config();

const prisma = new PrismaClient({
  log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
});
const app = express();
// Trust Render's reverse proxy so express-rate-limit reads the real client IP
app.set("trust proxy", 1);
const httpServer = createServer(app);

// Native shells: Tauri serves from tauri://localhost (custom protocol) or
// http(s)://tauri.localhost (localhost server mode); Capacitor/CapacitorJS
// apps use capacitor://localhost, older Ionic shells ionic://localhost.
// NOTE: the previous regex grouped the scheme incorrectly and never matched
// https://tauri.localhost, which made every desktop fetch fail CORS.
const NATIVE_ORIGIN_RE = /^(tauri|capacitor|ionic|asset):\/\/|^https?:\/\/tauri\.localhost/;
// LAN tunnels (dev phones, Cloudflare quick tunnels) are dev-only: in
// production every client is the Vercel app or a native shell.
const isProd = process.env.NODE_ENV === "production";
const DEV_ORIGIN_RE = isProd
  ? /$^/
  : /^(http:\/\/192\.168\.\d+\.\d+:\d+|https:\/\/[a-z0-9-]+\.trycloudflare\.com)$/;
app.use(cors({
  origin: (origin, callback) => {
    const allowed = [
      process.env.CLIENT_URL || "http://localhost:3000",
      "http://127.0.0.1:3000",
      "http://localhost:3000",
      "https://flopram.vercel.app",
    ];
    if (!origin || allowed.includes(origin) || NATIVE_ORIGIN_RE.test(origin) || DEV_ORIGIN_RE.test(origin || "")) {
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

async function processScheduledMessages() {
  try {
    const now = new Date();
    const due = await prisma.scheduledMessage.findMany({
      where: { sent: false, scheduleAt: { lte: now } },
    });
    for (const msg of due) {
      try {
        await prisma.message.create({
          data: { chatId: msg.chatId, senderId: msg.userId, text: msg.text, type: msg.type, fileUrl: msg.fileUrl, fileName: msg.fileName, fileSize: msg.fileSize },
        });
        await prisma.scheduledMessage.update({ where: { id: msg.id }, data: { sent: true } });
      } catch (e) {
        console.error("Failed to send scheduled message:", e);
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
