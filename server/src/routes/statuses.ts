import { Router, Response } from "express";
import { Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate } from "../middleware/auth";
import { AuthRequest } from "../types/express";
import { upload } from "../middleware/upload";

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
        user: { select: { id: true, username: true, avatar: true } },
        _count: { select: { views: true } },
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

      for (const userId of Object.keys(grouped)) {
        grouped[userId] = grouped[userId].map((s) => ({
          ...s,
          viewed: viewedSet.has(s.id),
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
        data.mediaUrl = `/uploads/${req.file.filename}`;
        data.mediaType = req.file.mimetype.startsWith("image/")
          ? "image"
          : req.file.mimetype.startsWith("video/")
          ? "video"
          : null;
      }

      const status = await prisma.status.create({
        data,
        include: {
          user: { select: { id: true, username: true, avatar: true } },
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
        statusId_userId: { statusId: (id as string), userId: req.userId! },
      },
    });

    if (!existing) {
      await prisma.statusView.create({
        data: { statusId: (req.params.id as string), userId: req.userId! },
      });
    }

    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/:id/views", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const status = await prisma.status.findUnique({ where: { id: (id as string) } });
    if (!status) return res.status(404).json({ error: "Status not found" });
    if (status.userId !== req.userId) return res.status(403).json({ error: "Forbidden" });

    const views = await prisma.statusView.findMany({
      where: { statusId: (id as string) },
      include: {
        user: { select: { id: true, username: true, avatar: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    return res.json(views);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.delete("/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const status = await prisma.status.findFirst({
      where: { id: (id as string), userId: req.userId },
    });
    if (!status) return res.status(404).json({ error: "Not found" });

    await prisma.status.delete({ where: { id: (id as string) } });
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

export default router;
