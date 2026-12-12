import { Router, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate } from "../middleware/auth";
import { AuthRequest } from "../types/express";
import webpush from "web-push";
import jwt from "jsonwebtoken";

const router = Router();
const prisma = new PrismaClient();

type VapidKeys = { publicKey: string; privateKey: string };

/**
 * VAPID configuration is resolved once per server process.
 *
 * Production previously depended entirely on VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY
 * being present in the Render dashboard. They were absent, so this module
 * silently disabled browser push while sockets still worked. To make push
 * self-healing (and to survive an environment that was never configured), we
 * fall back to a key pair generated once and persisted in Postgres.
 *
 * Explicit environment keys always win. They are still the recommended setup
 * for deployments that want key material outside the application database.
 */
let resolvedVapid: VapidKeys | null = null;
let vapidPromise: Promise<VapidKeys | null> | null = null;
let vapidReadyFor: string | null = null;

const VAPID_SUBJECT = process.env.VAPID_SUBJECT || "mailto:admin@flopram.app";

function normalizeVapidPublicKey(raw: string): string {
  return raw.trim().replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function applyVapid(keys: VapidKeys, source: string) {
  const publicKey = normalizeVapidPublicKey(keys.publicKey);
  const privateKey = keys.privateKey.trim();
  if (!publicKey || !privateKey) {
    throw new Error(`[push] ${source} VAPID keys are empty`);
  }
  webpush.setVapidDetails(VAPID_SUBJECT, publicKey, privateKey);
  resolvedVapid = { publicKey, privateKey };
  vapidReadyFor = publicKey;
  return resolvedVapid;
}

async function resolveVapid(): Promise<VapidKeys | null> {
  if (resolvedVapid) return resolvedVapid;
  if (vapidPromise) return vapidPromise;

  vapidPromise = (async () => {
    const envPublic = process.env.VAPID_PUBLIC_KEY?.trim();
    const envPrivate = process.env.VAPID_PRIVATE_KEY?.trim();
    if (envPublic && envPrivate) {
      try {
        return applyVapid({ publicKey: envPublic, privateKey: envPrivate }, "environment");
      } catch (err) {
        console.error(
          "[push] VAPID environment keys are invalid; falling back to stored keys.",
          err instanceof Error ? err.message : err
        );
      }
    }

    try {
      let stored = await prisma.pushConfig.findUnique({ where: { id: "default" } });
      if (!stored) {
        const generated = webpush.generateVAPIDKeys();
        try {
          stored = await prisma.pushConfig.create({
            data: { id: "default", publicKey: generated.publicKey, privateKey: generated.privateKey },
          });
          console.warn("[push] Generated and stored a new VAPID key pair because none was configured.");
        } catch {
          // Another instance may have generated keys concurrently. Use the
          // persisted pair rather than replacing it, otherwise subscriptions
          // created by the winning instance would become invalid.
          stored = await prisma.pushConfig.findUnique({ where: { id: "default" } });
        }
      }
      if (!stored) return null;
      return applyVapid({ publicKey: stored.publicKey, privateKey: stored.privateKey }, "database");
    } catch (err) {
      console.error("[push] Could not load or create VAPID keys:", err);
      return null;
    }
  })().finally(() => {
    vapidPromise = null;
  });

  return vapidPromise;
}

function normalizeKey(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > 512) return null;
    // Browsers hand back base64url strings. Older Flopram clients sent a JSON
    // array of byte values; accept those too so existing subscriptions heal.
    const normalized = trimmed.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
    return /^[A-Za-z0-9_-]+$/.test(normalized) ? normalized : null;
  }
  if (Array.isArray(value) && value.length > 0 && value.length <= 512) {
    if (!value.every((item) => Number.isInteger(item) && item >= 0 && item <= 255)) return null;
    return Buffer.from(value as number[]).toString("base64url");
  }
  return null;
}

/**
 * The push endpoint is user-controlled. web-push performs a server-side POST
 * to it, so allowing arbitrary hosts would turn the notification sender into
 * an SSRF primitive. Only the major browser push services are accepted.
 */
function isAllowedPushEndpoint(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || raw.length > 4096) return false;
  const host = url.hostname.toLowerCase();
  return (
    host === "fcm.googleapis.com" ||
    host === "web.push.apple.com" ||
    host === "push.services.mozilla.com" ||
    host.endsWith(".push.services.mozilla.com") ||
    host.endsWith(".notify.windows.com")
  );
}

function normalizeSubscription(body: any): { endpoint: string; p256dh: string; auth: string } | null {
  const endpoint = typeof body?.endpoint === "string" ? body.endpoint.trim() : "";
  const p256dh = normalizeKey(body?.p256dh);
  const auth = normalizeKey(body?.auth);
  if (!endpoint || !isAllowedPushEndpoint(endpoint) || !p256dh || !auth) return null;
  return { endpoint, p256dh, auth };
}

router.post("/subscribe", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const subscription = normalizeSubscription(req.body);
    if (!subscription) return res.status(400).json({ error: "Invalid push subscription" });

    const existing = await prisma.pushSubscription.findUnique({ where: { endpoint: subscription.endpoint } });
    if (existing) {
      await prisma.pushSubscription.update({
        where: { id: existing.id },
        data: {
          // The endpoint belongs to the currently authenticated browser. When
          // a different account signs in on that browser, ownership must move
          // with it or the new account would never receive notifications.
          userId: req.userId!,
          p256dh: subscription.p256dh,
          auth: subscription.auth,
          userAgent: req.headers["user-agent"],
        },
      });
      return res.json({ ok: true, updated: true });
    }

    await prisma.pushSubscription.create({
      data: {
        userId: req.userId!,
        endpoint: subscription.endpoint,
        p256dh: subscription.p256dh,
        auth: subscription.auth,
        userAgent: req.headers["user-agent"],
      },
    });
    return res.json({ ok: true });
  } catch (err) {
    console.error("Push subscribe error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

router.delete("/subscribe", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { endpoint } = req.body;
    if (!endpoint || typeof endpoint !== "string") return res.status(400).json({ error: "Missing endpoint" });
    await prisma.pushSubscription.deleteMany({ where: { endpoint, userId: req.userId! } });
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

// Native Android FCM registration. Tokens are device-scoped and move to the
// currently authenticated account when a device changes users.
router.post("/device", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
    if (!token || token.length > 4096 || /\\s/.test(token)) {
      return res.status(400).json({ error: "Invalid device token" });
    }
    await prisma.pushDevice.upsert({
      where: { token },
      create: { userId: req.userId!, token, platform: "android" },
      update: { userId: req.userId!, platform: "android", updatedAt: new Date() },
    });
    return res.json({ ok: true });
  } catch (err) {
    console.error("FCM device registration error:", err);
    return res.status(500).json({ error: "Device registration failed" });
  }
});

router.delete("/device", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
    if (!token) return res.status(400).json({ error: "Missing device token" });
    await prisma.pushDevice.deleteMany({ where: { token, userId: req.userId! } });
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: "Device removal failed" });
  }
});

router.get("/vapid-public-key", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  const keys = await resolveVapid();
  if (!keys) {
    return res.status(503).json({ error: "Push is not configured", publicKey: "" });
  }
  return res.json({ publicKey: keys.publicKey });
});

export default router;

export interface PushNotificationOptions {
  icon?: string;
  priority?: "normal" | "high";
  type?: "message" | "call" | "incoming_call" | "transaction";
  /** Web Push TTL. Call notifications should expire quickly. */
  ttlSeconds?: number;
  /** Lets a tapped call/missed-call notification open the right call. */
  callId?: string;
  senderName?: string;
  messageId?: string;
  chatName?: string;
  isGroup?: boolean;
  callerId?: string;
  callerName?: string;
  signalData?: unknown;
}

/**
 * Message previews are never sent through APNs/FCM/Web Push. Those providers
 * and the operating system notification surface are outside the E2EE trust
 * boundary. Keep message notifications content-free even during migration.
 * Call and transaction notifications retain their purpose-specific text.
 */
function privacySafeNotification(
  title: string,
  body: string,
  options: PushNotificationOptions
): { title: string; body: string; senderName: string; chatName: string } {
  if ((options.type || "message") === "message") {
    return { title: "Flopram", body: "New message", senderName: "", chatName: "" };
  }
  return {
    title,
    body,
    senderName: options.senderName || title,
    chatName: options.chatName || title,
  };
}

let fcmAccessToken: { value: string; expiresAt: number } | null = null;

async function getFcmAccessToken(): Promise<{ token: string; projectId: string } | null> {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  const service = JSON.parse(raw) as { project_id?: string; client_email?: string; private_key?: string };
  if (!service.project_id || !service.client_email || !service.private_key) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is missing project_id, client_email or private_key");
  }
  if (fcmAccessToken && fcmAccessToken.expiresAt > Date.now() + 60_000) {
    return { token: fcmAccessToken.value, projectId: service.project_id };
  }
  const now = Math.floor(Date.now() / 1000);
  const assertion = jwt.sign(
    {
      iss: service.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    },
    service.private_key,
    { algorithm: "RS256" }
  );
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!response.ok) throw new Error(`Google OAuth token request failed (${response.status})`);
  const result = await response.json() as { access_token?: string; expires_in?: number };
  if (!result.access_token) throw new Error("Google OAuth did not return an access token");
  fcmAccessToken = {
    value: result.access_token,
    expiresAt: Date.now() + Math.max(60, result.expires_in || 3600) * 1000,
  };
  return { token: result.access_token, projectId: service.project_id };
}

async function sendFirebaseNotification(
  userId: string,
  title: string,
  body: string,
  chatId?: string,
  icon?: string,
  options: PushNotificationOptions = {}
): Promise<void> {
  const devices = await prisma.pushDevice.findMany({ where: { userId } });
  if (!devices.length) return;
  if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    console.warn("[push] Native FCM skipped: FIREBASE_SERVICE_ACCOUNT_JSON is not configured.");
    return;
  }
  const credentials = await getFcmAccessToken();
  if (!credentials) return;
  const safe = privacySafeNotification(title, body, options);
  const data: Record<string, string> = {
    title: safe.title,
    body: safe.body,
    type: options.type || "message",
    icon: icon || "",
    senderAvatar: icon || "",
    chatId: chatId || "",
    callId: options.callId || "",
    callType: body.toLowerCase().includes("video") ? "video" : "voice",
    callerId: options.callerId || "",
    callerName: options.callerName || safe.senderName || safe.title,
    signalData: options.signalData ? JSON.stringify(options.signalData) : "",
    senderName: safe.senderName,
    messageId: options.messageId || "",
    chatName: safe.chatName,
    isGroup: options.isGroup ? "true" : "false",
    priority: options.priority === "high" ? "high" : "normal",
  };
  const ttl = options.ttlSeconds ?? (options.priority === "high" ? 60 : 3600);
  for (const device of devices) {
    try {
      const response = await fetch(
        `https://fcm.googleapis.com/v1/projects/${credentials.projectId}/messages:send`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${credentials.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            message: {
              token: device.token,
              // Data-only delivery lets the native service build a notification
              // with Flopram's deep-link routing and sender avatar instead of
              // Android displaying an uncustomized system notification.
              data,
              android: {
                // User-visible chat/call alerts should wake Doze-mode devices.
                priority: options.priority === "high" || options.type === "message" || options.type === "call" ? "HIGH" : "NORMAL",
                ttl: `${ttl}s`,
              },
            },
          }),
        }
      );
      if (!response.ok) {
        const detail = await response.text();
        if (response.status === 404 || detail.includes("UNREGISTERED") || detail.includes("INVALID_ARGUMENT")) {
          await prisma.pushDevice.deleteMany({ where: { id: device.id } }).catch(() => {});
        } else {
          console.error("[push] FCM delivery failed:", response.status, detail.slice(0, 300));
        }
      }
    } catch (err) {
      console.error("[push] FCM delivery error:", err);
    }
  }
}

/**
 * Send a Web Push notification to every browser subscription owned by a user.
 * A failure for one expired endpoint must never stop delivery to the others.
 * Native Android delivery is intentionally separate (see /push/device).
 */
export async function sendPushNotification(
  userId: string,
  title: string,
  body: string,
  chatId?: string,
  icon?: string,
  options: PushNotificationOptions = {}
) {
  try {
    // Native Android delivery is independent of browser VAPID configuration.
    try {
      await sendFirebaseNotification(userId, title, body, chatId, icon, options);
    } catch (error) {
      // A missing or misconfigured Firebase service account must not break
      // the existing browser Web Push delivery path.
      console.error("[push] Native FCM unavailable:", error);
    }
    const keys = await resolveVapid();
    if (!keys) {
      console.warn("[push] Browser notification skipped: no VAPID keys available.");
      return;
    }

    // The key pair may have changed after a restart/repair. Re-registering
    // details is cheap and keeps this module correct without relying on a
    // module-load side effect.
    if (vapidReadyFor !== keys.publicKey) {
      applyVapid(keys, "cached");
    }

    const subs = await prisma.pushSubscription.findMany({ where: { userId } });
    if (subs.length === 0) return;

    const safe = privacySafeNotification(title, body, options);
    const payload = JSON.stringify({
      title: safe.title,
      body: safe.body,
      icon: icon || "/logo.png",
      chatId,
      callId: options.callId,
      priority: options.priority || "normal",
      type: options.type || "message",
    });
    const ttl = options.ttlSeconds ?? (options.priority === "high" ? 60 : 60 * 60);

    for (const sub of subs) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
          { TTL: ttl, urgency: options.priority === "high" ? "high" : "normal" }
        );
      } catch (err: any) {
        const status = err?.statusCode;
        if (status === 404 || status === 410 || status === 401 || status === 403) {
          await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
          console.warn(`[push] Removed expired push subscription (HTTP ${status}).`);
        } else {
          console.error("[push] Delivery failed:", status || err?.message || err);
        }
      }
    }
  } catch (err) {
    console.error("Push notification error:", err);
  }
}

/** Exported for focused unit tests without opening a database connection. */
export const __pushInternals = { normalizeKey, isAllowedPushEndpoint, normalizeSubscription, privacySafeNotification };
