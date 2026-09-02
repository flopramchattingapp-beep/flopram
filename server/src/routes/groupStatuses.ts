import { Router, Response } from "express";
import { Response } from "express";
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

    const statuses = await prisma.groupStatus.findMany({
      where: { chatId },
      include: {
        user: { select: { id: true, username: true, avatar: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return res.json(statuses);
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
      },
      include: {
        user: { select: { id: true, username: true, avatar: true } },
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
      where: { id: (id as string), userId: req.userId },
    });
    if (!status) return res.status(404).json({ error: "Not found" });

    await prisma.groupStatus.delete({ where: { id: (id as string) } });
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/permissions/:chatId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const member = await prisma.chatMember.findFirst({
      where: { chatId: (chatId as string), userId: req.userId, role: "admin" },
    });
    if (!member) return res.status(403).json({ error: "Only admins" });

    const permissions = await prisma.groupStatusPermission.findMany({
      where: { chatId: (chatId as string) },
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
