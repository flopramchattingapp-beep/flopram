import { Router, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate } from "../middleware/auth";
import { AuthRequest } from "../types/express";
import webpush from "web-push";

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
  type?: "message" | "call" | "transaction";
  /** Web Push TTL. Call notifications should expire quickly. */
  ttlSeconds?: number;
  /** Lets a tapped call/missed-call notification open the right call. */
  callId?: string;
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
    const keys = await resolveVapid();
    if (!keys) {
      console.warn("[push] Notification skipped: no VAPID keys available.");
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

    const payload = JSON.stringify({
      title,
      body,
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
export const __pushInternals = { normalizeKey, isAllowedPushEndpoint, normalizeSubscription };
