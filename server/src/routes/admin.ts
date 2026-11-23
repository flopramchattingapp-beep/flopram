import { Router, Response } from "express";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { authLimiter } from "../middleware/rateLimit";
import { throttlePin, clearPinAttempts } from "../middleware/bruteForce";
import { authenticate, AuthRequest } from "../middleware/auth";

const router = Router();
const prisma = new PrismaClient();

function getClientIp(req: AuthRequest): string {
  const cfIp = req.headers["cf-connecting-ip"] as string;
  if (cfIp) return cfIp.trim();
  const xff = req.headers["x-forwarded-for"] as string;
  if (xff) return xff.split(",")[0].trim();
  return (req.ip || (req as any).socket?.remoteAddress || "").replace("::ffff:", "");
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
    const adminEmail = process.env.ADMIN_EMAIL;
    const adminSecret = process.env.ADMIN_SECRET;
    if (!adminSecret || !adminEmail) {
      return res.status(403).json({ error: "Admin not configured" });
    }
    // Constant-time compare: plain === leaks prefix info to timing attacks.
    const a = Buffer.from(secret || "");
    const b = Buffer.from(adminSecret);
    const match = a.length === b.length && crypto.timingSafeEqual(a, b);
    if (!match) {
      await prisma.activityLog.create({
        data: { adminId: req.userId!, action: "ADMIN_VERIFY_FAILED", details: `Failed admin verify attempt` },
      }).catch(() => {});
      return res.status(403).json({ error: "Invalid admin secret" });
    }
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: { id: true, username: true, email: true, isAdmin: true },
    });
    if (!user) return res.status(404).json({ error: "User not found" });
    if (user.email !== adminEmail) {
      return res.status(403).json({ error: "Only the designated admin email can be promoted" });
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
    const adminEmail = process.env.ADMIN_EMAIL;
    if (!adminEmail || requester?.email !== adminEmail) {
      return res.status(403).json({ error: "Only the system owner can manage admins" });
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
        action: isAdmin ? "GRANT_ADMIN" : "REVOKE_ADMIN",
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


// Platform operations: business and commerce visibility. These endpoints are
// read-only by design; state-changing actions remain in their domain routes
// and must be explicitly audited before being exposed in the admin UI.
router.get("/businesses", authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const q = String(req.query.q || "").trim();
    const businesses = await prisma.businessProfile.findMany({
      where: q ? {
        OR: [
          { businessName: { contains: q, mode: "insensitive" } },
          { category: { contains: q, mode: "insensitive" } },
          { user: { username: { contains: q, mode: "insensitive" } } },
          { user: { email: { contains: q, mode: "insensitive" } } },
        ],
      } : {},
      include: {
        user: {
          select: {
            id: true, username: true, email: true, isBanned: true,
            isVerified: true, createdAt: true,
            _count: { select: { catalogItems: true, ownedOrders: true, bookingsOwned: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return res.json(businesses);
  } catch {
    return res.status(500).json({ error: "Unable to load businesses" });
  }
});

router.get("/commerce", authenticate, requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const [orders, bookings, payments, catalogItems, businesses] = await Promise.all([
      prisma.order.count(),
      prisma.booking.count(),
      prisma.paymentAttempt.count(),
      prisma.catalogItem.count(),
      prisma.businessProfile.count(),
    ]);
    const [recentOrders, recentBookings, recentPayments] = await Promise.all([
      prisma.order.findMany({
        include: {
          customer: { select: { id: true, username: true } },
          businessOwner: { select: { id: true, username: true, businessProfile: { select: { businessName: true } } } },
          items: { select: { id: true, itemName: true, quantity: true, lineTotalCents: true, currency: true } },
          paymentAttempts: { select: { id: true, status: true, provider: true, amountCents: true, currency: true, createdAt: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      prisma.booking.findMany({
        include: {
          customer: { select: { id: true, username: true } },
          businessOwner: { select: { id: true, username: true, businessProfile: { select: { businessName: true } } } },
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      prisma.paymentAttempt.findMany({
        select: {
          id: true, orderId: true, amountCents: true, currency: true,
          status: true, provider: true, providerReference: true, createdAt: true,
          customer: { select: { id: true, username: true } },
          businessOwner: { select: { id: true, username: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
    ]);
    return res.json({
      totals: { businesses, catalogItems, orders, bookings, payments },
      recentOrders, recentBookings, recentPayments,
    });
  } catch {
    return res.status(500).json({ error: "Unable to load commerce operations" });
  }
});

router.get("/health-summary", authenticate, requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [newUsers24h, messages24h, orders24h, bookings24h, failedPayments, pendingOrders, pendingBookings] = await Promise.all([
      prisma.user.count({ where: { createdAt: { gte: since } } }),
      prisma.message.count({ where: { createdAt: { gte: since } } }),
      prisma.order.count({ where: { createdAt: { gte: since } } }),
      prisma.booking.count({ where: { createdAt: { gte: since } } }),
      prisma.paymentAttempt.count({ where: { status: { in: ["FAILED", "EXPIRED"] }, updatedAt: { gte: since } } }),
      prisma.order.count({ where: { status: "PENDING" } }),
      prisma.booking.count({ where: { status: { in: ["REQUESTED", "PENDING"] } } }),
    ]);
    return res.json({ window: "24h", newUsers24h, messages24h, orders24h, bookings24h, failedPayments, pendingOrders, pendingBookings });
  } catch {
    return res.status(500).json({ error: "Unable to load platform health summary" });
  }
});

export default router;
