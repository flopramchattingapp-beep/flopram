import { Response } from "express";`nimport { Router, Response } from "express";
import { authenticate, AuthRequest } from "../middleware/auth";
import { PrismaClient } from "@prisma/client";

const router = Router();
const prisma = new PrismaClient();

const levelFor = (xp: number) => Math.floor(Math.sqrt(xp / 50)) + 1;
const xpForLevel = (level: number) => Math.pow(level - 1, 2) * 50;

router.get("/me", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const u = await prisma.user.findUnique({
      where: { id: req.userId! },
      select: { xp: true, streak: true, lastActiveDay: true, createdAt: true },
    });
    if (!u) return res.status(404).json({ error: "User not found" });
    const today = new Date().toDateString();
    const checkedInToday = !!u.lastActiveDay && new Date(u.lastActiveDay).toDateString() === today;
    const level = levelFor(u.xp);
    const curBase = xpForLevel(level);
    const nextBase = xpForLevel(level + 1);
    return res.json({
      xp: u.xp,
      level,
      levelProgress: Math.min(1, (u.xp - curBase) / Math.max(nextBase - curBase, 1)),
      xpToNextLevel: Math.max(0, nextBase - u.xp),
      streak: u.streak,
      checkedInToday,
      memberSince: u.createdAt,
    });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/check-in", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const u = await prisma.user.findUnique({ where: { id: req.userId! }, select: { streak: true, lastActiveDay: true, xp: true } });
    if (!u) return res.status(404).json({ error: "User not found" });
    const now = new Date();
    const today = now.toDateString();
    if (u.lastActiveDay && new Date(u.lastActiveDay).toDateString() === today) {
      return res.json({ alreadyCheckedIn: true, streak: u.streak, xp: u.xp });
    }
    const yesterday = new Date(now.getTime() - 86400000).toDateString();
    const streak = u.lastActiveDay && new Date(u.lastActiveDay).toDateString() === yesterday ? u.streak + 1 : 1;
    const bonusXp = 10 + Math.min(streak, 7) * 5;
    const updated = await prisma.user.update({
      where: { id: req.userId! },
      data: { streak, lastActiveDay: now, xp: { increment: bonusXp } },
    });
    return res.json({ alreadyCheckedIn: false, streak: updated.streak, xpGained: bonusXp, xp: updated.xp, level: levelFor(updated.xp) });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/leaderboard", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const top = await prisma.user.findMany({
      where: { isAdmin: false, isBanned: false },
      orderBy: { xp: "desc" },
      take: 20,
      select: { id: true, username: true, avatar: true, xp: true, streak: true },
    });
    const meIndex = top.findIndex((u) => u.id === req.userId);
    return res.json({
      leaderboard: top.map((u, i) => ({ rank: i + 1, ...u, level: levelFor(u.xp), isMe: u.id === req.userId })),
      myRank: meIndex >= 0 ? meIndex + 1 : null,
    });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

export default router;

