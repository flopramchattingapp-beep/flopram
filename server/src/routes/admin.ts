import { Router, Response } from "express";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { authLimiter } from "../middleware/rateLimit";
import { throttlePin, clearPinAttempts } from "../middleware/bruteForce";
import { authenticate, AuthRequest } from "../middleware/auth";
import { sendPushNotification } from "./push";

const router = Router();
const prisma = new PrismaClient();

function getClientIp(req: AuthRequest): string {
  const cfIp = req.headers["cf-connecting-ip"] as string;
  if (cfIp) return cfIp.trim();
  const xff = req.headers["x-forwarded-for"] as string;
  if (xff) return xff.split(",")[0].trim();
  return (req.ip || (req as any).socket?.remoteAddress || "").replace("::ffff:", "");
}

function getApprovedAdminEmails(): Set<string> {
  const configured = [
    process.env.ADMIN_EMAIL || "",
    ...(process.env.ADMIN_EMAILS || "").split(","),
  ];
  return new Set(configured.map((email) => email.trim().toLowerCase()).filter(Boolean));
}

function requireAdmin(req: AuthRequest, res: Response, next: Function) {
  if (!req.userId) {
    return res.status(401).json({ error: "Not authenticated" });
  }
  const allowlist = (process.env.ADMIN_IP_ALLOWLIST || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (allowlist.length > 0) {
    const clientIp = getClientIp(req);
    const normalizedIp = clientIp.replace("::ffff:", "");
    const allowed = allowlist.some((a) => a.replace("::ffff:", "") === normalizedIp);
    if (!allowed) {
      prisma.activityLog.create({
        data: { adminId: req.userId!, action: "ADMIN_IP_BLOCKED", details: `Blocked IP ${clientIp}` },
      }).catch(() => {});
      return res.status(403).json({ error: `Admin IP not allowed (${clientIp})` });
    }
  }
  prisma.user.findUnique({ where: { id: req.userId }, select: { isAdmin: true, isBanned: true, twoFactorEnabled: true } })
    .then((user) => {
      if (!user?.isAdmin) {
        return res.status(403).json({ error: "Admin access required" });
      }
      if (user.isBanned) {
        return res.status(403).json({ error: "Admin account banned" });
      }
      if (!user.twoFactorEnabled) {
        return res.status(403).json({ error: "Admin 2FA required — enable two-step verification first" });
      }
      next();
    })
    .catch(() => {
      return res.status(500).json({ error: "Server error" });
    });
}

router.post("/verify", authenticate, authLimiter, throttlePin(() => "admin-verify", 10), async (req: AuthRequest, res: Response) => {
  try {
    const secret = req.headers["x-admin-secret"] as string;
    const adminSecret = process.env.ADMIN_SECRET;
    const approvedEmails = getApprovedAdminEmails();
    if (!adminSecret || approvedEmails.size === 0) {
      return res.status(403).json({ error: "Admin not configured" });
    }
    // Constant-time compare: plain === leaks prefix info to timing attacks.
    const a = Buffer.from(secret || "");
    const b = Buffer.from(adminSecret);
    const match = a.length === b.length && crypto.timingSafeEqual(a, b);
    if (!match) {
      await prisma.activityLog.create({
        data: { adminId: req.userId!, action: "ADMIN_VERIFY_FAILED", details: "Failed admin verify attempt" },
      }).catch(() => {});
      return res.status(403).json({ error: "Invalid admin secret" });
    }
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: { id: true, username: true, email: true, isAdmin: true },
    });
    if (!user) return res.status(404).json({ error: "User not found" });
    if (!approvedEmails.has(user.email.trim().toLowerCase())) {
      return res.status(403).json({ error: "This email is not approved for administrator access" });
    }
    if (!user.isAdmin) {
      await prisma.user.update({ where: { id: user.id }, data: { isAdmin: true } });
      await prisma.activityLog.create({
        data: { adminId: user.id, action: "ADMIN_PROMOTED_SECURE", details: `Secure promotion for ${user.email}` },
      });
    }
    clearPinAttempts("admin-verify");
    return res.json({ ok: true, isAdmin: true, username: user.username });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/stats", authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const [userCount, messageCount, chatCount, groupCount, statusCount, onlineCount, bannedCount, verifiedCount] = await Promise.all([
      prisma.user.count(),
      prisma.message.count(),
      prisma.chat.count(),
      prisma.chat.count({ where: { isGroup: true } }),
      prisma.status.count({ where: { expiresAt: { gt: new Date() } } }),
      prisma.user.count({ where: { online: true } }),
      prisma.user.count({ where: { isBanned: true } }),
      prisma.user.count({ where: { isVerified: true } }),
    ]);

    const recentMessages = await prisma.message.count({
      where: { createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
    });

    return res.json({
      users: userCount,
      messages: messageCount,
      chats: chatCount,
      groups: groupCount,
      activeStatuses: statusCount,
      onlineNow: onlineCount,
      banned: bannedCount,
      verified: verifiedCount,
      messagesLast24h: recentMessages,
    });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/users", authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const q = req.query.q as string;
    const users = await prisma.user.findMany({
      where: q ? {
        OR: [
          { username: { contains: q, mode: "insensitive" } },
          { email: { contains: q, mode: "insensitive" } },
        ],
      } : {},
      select: {
        id: true, username: true, email: true, avatar: true, phone: true,
        online: true, lastSeen: true, isAdmin: true, isVerified: true,
        isBanned: true, banReason: true, createdAt: true,
        _count: { select: { messages: true, chatMembers: true, statuses: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return res.json(users);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/users/:id", authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.params.id },
      select: {
        id: true, username: true, email: true, avatar: true, phone: true,
        online: true, lastSeen: true, isAdmin: true, isVerified: true,
        isBanned: true, banReason: true, createdAt: true, updatedAt: true,
        twoFactorEnabled: true, blockedUsers: true,
        lastSeenVisibility: true, profilePicVisibility: true,
        _count: { select: { messages: true, chatMembers: true, statuses: true, sentPayments: true, receivedPayments: true } },
      },
    });
    if (!user) return res.status(404).json({ error: "User not found" });

    const recentMessages = await prisma.message.findMany({
      where: { senderId: req.params.id },
      select: { id: true, text: true, type: true, chatId: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 20,
    });

    const chats = await prisma.chatMember.findMany({
      where: { userId: req.params.id },
      select: { chat: { select: { id: true, name: true, isGroup: true } } },
      take: 30,
    });

    return res.json({ ...user, recentMessages, chats: chats.map((c) => c.chat) });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/users/:id/ban", authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { ban, reason } = req.body;
    const user = await prisma.user.update({
      where: { id: req.params.id },
      data: { isBanned: !!ban, banReason: ban ? (reason || "Banned by admin") : null },
      select: { id: true, username: true, isBanned: true, banReason: true },
    });

    await prisma.activityLog.create({
      data: {
        adminId: req.userId!,
        action: ban ? "BAN_USER" : "UNBAN_USER",
        targetId: req.params.id,
        details: reason || (ban ? "Banned by admin" : "Unbanned by admin"),
      },
    });

    return res.json(user);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/users/:id/verify", authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const { verified } = req.body;
    const user = await prisma.user.update({
      where: { id: req.params.id },
      data: { isVerified: !!verified },
      select: { id: true, username: true, isVerified: true },
    });

    await prisma.activityLog.create({
      data: {
        adminId: req.userId!,
        action: verified ? "VERIFY_USER" : "UNVERIFY_USER",
        targetId: req.params.id,
      },
    });

    return res.json(user);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/users/:id/admin", authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const requester = await prisma.user.findUnique({ where: { id: req.userId! }, select: { email: true } });
    const systemOwnerEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
    if (!systemOwnerEmail || requester?.email.trim().toLowerCase() !== systemOwnerEmail) {
      return res.status(403).json({ error: "Only the system owner can manage administrators" });
    }
    const { isAdmin } = req.body;
    if (isAdmin) {
      return res.status(403).json({ error: "Admin creation is disabled for security" });
    }
    const user = await prisma.user.update({
      where: { id: req.params.id },
      data: { isAdmin: !!isAdmin },
      select: { id: true, username: true, isAdmin: true },
    });

    await prisma.activityLog.create({
      data: {
        adminId: req.userId!,
        action: "REVOKE_ADMIN",
        targetId: req.params.id,
      },
    });

    return res.json(user);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.delete("/users/:id", authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const target = await prisma.user.findUnique({ where: { id: req.params.id }, select: { id: true, isAdmin: true } });
    if (!target) return res.status(404).json({ error: "User not found" });
    if (target.isAdmin) return res.status(403).json({ error: "Cannot delete admin users" });

    await prisma.activityLog.create({
      data: { adminId: req.userId!, action: "DELETE_USER", targetId: req.params.id },
    });

    await prisma.user.delete({ where: { id: req.params.id } });
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/messages", authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const q = req.query.q as string;
    const chatId = req.query.chatId as string;
    const messages = await prisma.message.findMany({
      where: {
        deletedForEveryone: false,
        ...(chatId ? { chatId } : {}),
        ...(q ? { text: { contains: q, mode: "insensitive" } } : {}),
      },
      include: {
        sender: { select: { id: true, username: true, avatar: true } },
        chat: { select: { id: true, name: true, isGroup: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return res.json(messages);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/chats", authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const chats = await prisma.chat.findMany({
      include: {
        members: {
          include: {
            user: { select: { id: true, username: true, avatar: true, online: true } },
          },
        },
        _count: { select: { messages: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: 100,
    });

    return res.json(chats.map((c) => ({
      id: c.id,
      name: c.name,
      isGroup: c.isGroup,
      memberCount: c.members.length,
      messageCount: c._count.messages,
      members: c.members.map((m) => m.user),
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    })));
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/activity", authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const logs = await prisma.activityLog.findMany({
      include: {
        admin: { select: { id: true, username: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return res.json(logs);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

// Support inbox: paid tiers first (priority support), then newest.
router.get("/feedback", authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const items = await prisma.feedback.findMany({
      include: { user: { select: { id: true, username: true, email: true } } },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    const rank = (t: string) => (t === "business" ? 0 : t === "premium" ? 1 : 2);
    items.sort((a, b) => rank(a.tier) - rank(b.tier));
    return res.json(items);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/messages/:chatId", authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const messages = await prisma.message.findMany({
      where: { chatId: req.params.chatId, deletedForEveryone: false },
      include: {
        sender: { select: { id: true, username: true, avatar: true } },
      },
      orderBy: { createdAt: "asc" },
      take: 200,
    });
    return res.json(messages);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/announcements", authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const title = typeof req.body?.title === "string" ? req.body.title.trim().slice(0, 120) : "";
    const body = typeof req.body?.body === "string" ? req.body.body.trim().slice(0, 1200) : "";
    const requestedType = req.body?.type === "update_available" ? "update_available" : "admin_announcement";
    const rawIds = req.body?.userIds;
    if (!title || !body) return res.status(400).json({ error: "A title and message body are required." });
    if (rawIds !== undefined && (!Array.isArray(rawIds) || rawIds.length > 1000 || !rawIds.every((id: unknown) => typeof id === "string" && id.length > 0 && id.length <= 64))) {
      return res.status(400).json({ error: "userIds must be an array of at most 1,000 valid user ids." });
    }
    const recipients = Array.isArray(rawIds)
      ? await prisma.user.findMany({ where: { id: { in: [...new Set(rawIds as string[])] } }, select: { id: true } })
      : await prisma.user.findMany({ select: { id: true } });
    if (Array.isArray(rawIds) && recipients.length !== new Set(rawIds as string[]).size) {
      return res.status(400).json({ error: "One or more recipients do not exist." });
    }
    const delivery = await Promise.allSettled(recipients.map(({ id }) =>
      sendPushNotification(id, title, body, undefined, undefined, {
        type: requestedType,
        priority: "normal",
        url: requestedType === "update_available" ? "/download" : "/",
      })
    ));
    const failed = delivery.filter((result) => result.status === "rejected").length;
    await prisma.activityLog.create({
      data: {
        adminId: req.userId!,
        action: requestedType === "update_available" ? "UPDATE_NOTICE_SENT" : "ADMIN_ANNOUNCEMENT_SENT",
        details: `Notification sent to ${recipients.length - failed} of ${recipients.length} recipients`,
      },
    }).catch(() => {});
    return res.status(202).json({ ok: true, recipients: recipients.length, failed });
  } catch (error) {
    console.error("Admin announcement failed:", error);
    return res.status(500).json({ error: "Announcement could not be sent." });
  }
});

export default router;
