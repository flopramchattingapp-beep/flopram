import { Router, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate, AuthRequest } from "../middleware/auth";

const router = Router();
const prisma = new PrismaClient();

router.get("/chat/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { chatId } = req.params;
    const member = await prisma.chatMember.findFirst({
      where: { chatId, userId: req.userId },
    });
    if (!member) return res.status(403).json({ error: "Not a member" });

    // 4.4.6 — group statuses expire after 24h like 1-1 statuses
    // (statuses.ts). Rows created before expiresAt existed have NULL and
    // are treated as unexpired.
    const now = new Date();
    const statuses = await prisma.groupStatus.findMany({
      where: { chatId, OR: [{ expiresAt: { gt: now } }, { expiresAt: null }] },
      include: {
        user: { select: { id: true, username: true, avatar: true } },
        _count: { select: { views: true, likes: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const withFlags = await Promise.all(
      statuses.map(async (s: any) => {
        const [viewed, liked] = await Promise.all([
          prisma.groupStatusView.findUnique({
            where: { groupStatusId_userId: { groupStatusId: s.id, userId: req.userId! } },
          }),
          prisma.groupStatusLike.findUnique({
            where: { groupStatusId_userId: { groupStatusId: s.id, userId: req.userId! } },
          }),
        ]);
        return { ...s, viewed: !!viewed, liked: !!liked };
      })
    );

    return res.json(withFlags);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/chat/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { chatId } = req.params;
    const { text, mediaUrl, mediaType } = req.body;

    const member = await prisma.chatMember.findFirst({
      where: { chatId, userId: req.userId, role: "admin" },
    });

    if (!member) {
      const permission = await prisma.groupStatusPermission.findFirst({
        where: { chatId, userId: req.userId },
      });
      if (!permission) {
        return res.status(403).json({ error: "Only admins or permitted members can post statuses" });
      }
    }

    const status = await prisma.groupStatus.create({
      data: {
        text: text || null,
        mediaUrl: mediaUrl || null,
        mediaType: mediaType || null,
        chatId,
        userId: req.userId!,
        // 4.4.6 — 24h expiry, same as 1-1 statuses (statuses.ts:80).
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
      include: {
        user: { select: { id: true, username: true, avatar: true } },
        _count: { select: { views: true, likes: true } },
      },
    });

    return res.status(201).json(status);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.delete("/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const status = await prisma.groupStatus.findFirst({
      where: { id: req.params.id, userId: req.userId },
    });
    if (!status) return res.status(404).json({ error: "Not found" });

    await prisma.groupStatus.delete({ where: { id: req.params.id } });
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

// 4.4.6 — likes + views, mirroring statuses.ts exactly (toggle like,
// owner-only views/likes lists). A member may only view/like a status in
// a chat they belong to; liking your own status is a 400 like 1-1.
async function groupStatusVisibleFor(req: AuthRequest, id: string) {
  const status = await prisma.groupStatus.findUnique({ where: { id } });
  if (!status) return { status: null as any, error: { code: 404, body: { error: "Group status not found" } } };
  const member = await prisma.chatMember.findFirst({
    where: { chatId: status.chatId, userId: req.userId },
  });
  if (!member) return { status: null as any, error: { code: 403, body: { error: "Not a member" } } };
  return { status, error: null };
}

router.post("/:id/view", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { error } = await groupStatusVisibleFor(req, req.params.id);
    if (error) return res.status(error.code).json(error.body);
    const existing = await prisma.groupStatusView.findUnique({
      where: { groupStatusId_userId: { groupStatusId: req.params.id, userId: req.userId! } },
    });
    if (!existing) {
      await prisma.groupStatusView.create({
        data: { groupStatusId: req.params.id, userId: req.userId! },
      });
    }
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/:id/views", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { status, error } = await groupStatusVisibleFor(req, req.params.id);
    if (error) return res.status(error.code).json(error.body);
    if (status.userId !== req.userId) return res.status(403).json({ error: "Forbidden" });
    const views = await prisma.groupStatusView.findMany({
      where: { groupStatusId: req.params.id },
      include: { user: { select: { id: true, username: true, avatar: true, isVerified: true } } },
      orderBy: { createdAt: "asc" },
    });
    return res.json(views);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/:id/likes", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { status, error } = await groupStatusVisibleFor(req, req.params.id);
    if (error) return res.status(error.code).json(error.body);
    if (status.userId !== req.userId) return res.status(403).json({ error: "Forbidden" });
    const likes = await prisma.groupStatusLike.findMany({
      where: { groupStatusId: req.params.id },
      include: { user: { select: { id: true, username: true, avatar: true } } },
      orderBy: { createdAt: "asc" },
    });
    return res.json(likes);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/:id/like", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { status, error } = await groupStatusVisibleFor(req, req.params.id);
    if (error) return res.status(error.code).json(error.body);
    if (status.userId === req.userId) return res.status(400).json({ error: "You cannot like your own status" });
    const existing = await prisma.groupStatusLike.findUnique({
      where: { groupStatusId_userId: { groupStatusId: req.params.id, userId: req.userId! } },
    });
    let liked: boolean;
    if (existing) {
      await prisma.groupStatusLike.delete({ where: { id: existing.id } });
      liked = false;
    } else {
      await prisma.groupStatusLike.create({
        data: { groupStatusId: req.params.id, userId: req.userId! },
      });
      liked = true;
    }
    const count = await prisma.groupStatusLike.count({ where: { groupStatusId: req.params.id } });
    return res.json({ liked, count });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/permissions/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const member = await prisma.chatMember.findFirst({
      where: { chatId: req.params.chatId, userId: req.userId, role: "admin" },
    });
    if (!member) return res.status(403).json({ error: "Only admins" });

    const permissions = await prisma.groupStatusPermission.findMany({
      where: { chatId: req.params.chatId },
      include: {
        user: { select: { id: true, username: true, avatar: true } },
      },
    });

    return res.json(permissions);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/permissions/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { chatId } = req.params;
    const { userId } = req.body;

    const member = await prisma.chatMember.findFirst({
      where: { chatId, userId: req.userId, role: "admin" },
    });
    if (!member) return res.status(403).json({ error: "Only admins" });

    const existing = await prisma.groupStatusPermission.findFirst({
      where: { chatId, userId },
    });
    if (existing) return res.status(400).json({ error: "Already granted" });

    const permission = await prisma.groupStatusPermission.create({
      data: { chatId, userId, grantedBy: req.userId! },
      include: {
        user: { select: { id: true, username: true, avatar: true } },
      },
    });

    return res.status(201).json(permission);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.delete("/permissions/:chatId/:userId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { chatId, userId } = req.params;

    const member = await prisma.chatMember.findFirst({
      where: { chatId, userId: req.userId, role: "admin" },
    });
    if (!member) return res.status(403).json({ error: "Only admins" });

    await prisma.groupStatusPermission.deleteMany({
      where: { chatId, userId },
    });

    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

export default router;
