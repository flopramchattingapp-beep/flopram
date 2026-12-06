import { Router, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate } from "../middleware/auth";
import { AuthRequest } from "../types/express";
import { getUploadedFileUrl, upload } from "../middleware/upload";

const router = Router();
const prisma = new PrismaClient();

router.get("/", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const now = new Date();
    const statuses = await prisma.status.findMany({
      where: {
        expiresAt: { gt: now },
      },
      include: {
        user: { select: { id: true, username: true, avatar: true, isVerified: true } },
        _count: { select: { views: true, likes: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const grouped: Record<string, any[]> = {};
    for (const s of statuses) {
      if (!grouped[s.userId]) grouped[s.userId] = [];
      grouped[s.userId].push({
        ...s,
        viewed: false,
      });
    }

    if (req.userId) {
      const viewIds = await prisma.statusView.findMany({
        where: { userId: req.userId },
        select: { statusId: true },
      });
      const viewedSet = new Set(viewIds.map((v) => v.statusId));
      const likeIds = await prisma.statusLike.findMany({
        where: { userId: req.userId },
        select: { statusId: true },
      });
      const likedSet = new Set(likeIds.map((l) => l.statusId));

      for (const userId of Object.keys(grouped)) {
        grouped[userId] = grouped[userId].map((s) => ({
          ...s,
          viewed: viewedSet.has(s.id),
          liked: likedSet.has(s.id),
        }));
      }
    }

    const result = Object.entries(grouped).map(([userId, items]) => ({
      userId,
      user: items[0].user,
      statuses: items,
      allViewed: items.every((s: any) => s.viewed),
    }));

    result.sort((a, b) => {
      if (a.allViewed !== b.allViewed) return a.allViewed ? 1 : -1;
      const latestA = new Date(a.statuses[0].createdAt).getTime();
      const latestB = new Date(b.statuses[0].createdAt).getTime();
      return latestB - latestA;
    });

    return res.json(result);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post(
  "/",
  authenticate,
  upload.single("media"),
  async (req: AuthRequest, res: Response) => {
    try {
      const { text, backgroundColor } = req.body;
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

      const data: any = {
        text: text || null,
        backgroundColor: backgroundColor || "#16a34a",
        userId: req.userId!,
        expiresAt,
      };

      if (req.file) {
        data.mediaUrl = getUploadedFileUrl(req.file);
        const mimeType = (req.file.mimetype || "").split(";")[0].toLowerCase();
        const extension = req.file.originalname.split(".").pop()?.toLowerCase() || "";
        const videoExtensions = new Set(["mp4", "m4v", "mov", "webm", "3gp", "3gpp", "3g2", "mkv", "avi", "mpeg", "mpg"]);
        const imageExtensions = new Set(["jpg", "jpeg", "png", "webp", "gif", "heic", "heif"]);
        data.mediaType = mimeType.startsWith("image/") || imageExtensions.has(extension) ? "image" : mimeType.startsWith("video/") || videoExtensions.has(extension) ? "video" : null;
        if (!data.mediaType) return res.status(415).json({ error: "Unsupported status media type" });
      }

      const status = await prisma.status.create({
        data,
        include: {
          user: { select: { id: true, username: true, avatar: true, isVerified: true } },
          _count: { select: { views: true } },
        },
      });

      return res.status(201).json(status);
    } catch {
      return res.status(500).json({ error: "Server error" });
    }
  }
);

router.post("/:id/view", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const existing = await prisma.statusView.findUnique({
      where: {
        statusId_userId: { statusId: req.params.id, userId: req.userId! },
      },
    });

    if (!existing) {
      await prisma.statusView.create({
        data: { statusId: req.params.id, userId: req.userId! },
      });
    }

    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/:id/views", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const status = await prisma.status.findUnique({ where: { id: req.params.id } });
    if (!status) return res.status(404).json({ error: "Status not found" });
    if (status.userId !== req.userId) return res.status(403).json({ error: "Forbidden" });

    const views = await prisma.statusView.findMany({
      where: { statusId: req.params.id },
      include: {
        user: { select: { id: true, username: true, avatar: true, isVerified: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    return res.json(views);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/:id/likes", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const status = await prisma.status.findUnique({ where: { id: req.params.id } });
    if (!status) return res.status(404).json({ error: "Status not found" });
    if (status.userId !== req.userId) return res.status(403).json({ error: "Forbidden" });

    const likes = await prisma.statusLike.findMany({
      where: { statusId: req.params.id },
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
    const status = await prisma.status.findUnique({ where: { id: req.params.id } });
    if (!status) return res.status(404).json({ error: "Status not found" });
    if (status.userId === req.userId) return res.status(400).json({ error: "You cannot like your own status" });

    const existing = await prisma.statusLike.findUnique({
      where: {
        statusId_userId: { statusId: req.params.id, userId: req.userId! },
      },
    });

    let liked: boolean;
    if (existing) {
      await prisma.statusLike.delete({ where: { id: existing.id } });
      liked = false;
    } else {
      await prisma.statusLike.create({
        data: { statusId: req.params.id, userId: req.userId! },
      });
      liked = true;
    }

    const count = await prisma.statusLike.count({ where: { statusId: req.params.id } });
    return res.json({ liked, count });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.delete("/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const status = await prisma.status.findFirst({
      where: { id: req.params.id, userId: req.userId },
    });
    if (!status) return res.status(404).json({ error: "Not found" });

    await prisma.status.delete({ where: { id: req.params.id } });
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

export default router;
