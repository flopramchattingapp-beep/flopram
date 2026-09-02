import { Response } from "express";`nimport { Router } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate, AuthRequest } from "../middleware/auth";

const router = Router();
const prisma = new PrismaClient();

router.get("/", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const calls = await prisma.call.findMany({
      where: {
        OR: [{ callerId: userId }, { calleeId: userId }],
      },
      include: {
        caller: { select: { id: true, username: true, avatar: true } },
        callee: { select: { id: true, username: true, avatar: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    res.json(calls);
  } catch (err) {
    console.error("Failed to fetch calls:", err);
    res.status(500).json({ error: "Failed to fetch calls" });
  }
});

router.delete("/", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    await prisma.call.deleteMany({
      where: {
        OR: [{ callerId: userId }, { calleeId: userId }],
      },
    });
    res.json({ success: true });
  } catch (err) {
    console.error("Failed to clear calls:", err);
    res.status(500).json({ error: "Failed to clear calls" });
  }
});

export default router;

