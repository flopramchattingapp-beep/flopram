import { Response } from "express";`nimport { Router, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate } from "../middleware/auth";
import { AuthRequest } from "../types/express";
import webpush from "web-push";

const router = Router();
const prisma = new PrismaClient();

if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:admin@flopram.app",
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );
} else {
  console.warn("[push] VAPID keys not configured - push notifications disabled");
}

router.post("/subscribe", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { endpoint, p256dh, auth } = req.body;
    if (!endpoint || !p256dh || !auth) return res.status(400).json({ error: "Missing subscription data" });

    const existing = await prisma.pushSubscription.findUnique({ where: { endpoint } });
    if (existing) {
      await prisma.pushSubscription.update({
        where: { id: existing.id },
        data: { p256dh, auth, userAgent: req.headers["user-agent"] },
      });
      return res.json({ ok: true });
    }

    await prisma.pushSubscription.create({
      data: { userId: req.userId!, endpoint, p256dh, auth, userAgent: req.headers["user-agent"] },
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
    if (!endpoint) return res.status(400).json({ error: "Missing endpoint" });
    await prisma.pushSubscription.deleteMany({ where: { endpoint, userId: req.userId! } });
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/vapid-public-key", (_req, res) => {
  res.json({ publicKey: process.env.VAPID_PUBLIC_KEY || "" });
});

export default router;

export async function sendPushNotification(userId: string, title: string, body: string, chatId?: string, icon?: string) {
  try {
    if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return;
    const subs = await prisma.pushSubscription.findMany({ where: { userId } });
    if (subs.length === 0) return;

    const payload = JSON.stringify({ title, body, icon: icon || "/logo.png", chatId });
    for (const sub of subs) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload
        );
      } catch (err: any) {
        if (err.statusCode === 410 || err.statusCode === 404) {
          await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
        }
      }
    }
  } catch (err) {
    console.error("Push notification error:", err);
  }
}
