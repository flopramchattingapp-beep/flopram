import { Router, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate, AuthRequest } from "../middleware/auth";

const router = Router();
const prisma = new PrismaClient();

// 4.4.6 — POST /api/reports (new; Phase 3). The chat options menu needed
// a real "Report" action and the backend had no report intake at all
// (only app feedback, which is a different thing). Reports are stored in
// the Report model for admin review; there is no admin review UI yet, so
// a report is recorded and acknowledged, not yet actioned in-app — the
// client says exactly that. Blocking (the immediate, user-side remedy)
// stays on PUT /api/auth/profile { blockedUsers }.

const REASONS = ["spam", "harassment", "scam", "inappropriate", "other"] as const;

router.post("/", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { reportedUserId, reason, details, chatId } = req.body ?? {};
    if (typeof reportedUserId !== "string" || reportedUserId.trim().length === 0) {
      return res.status(400).json({ error: "reportedUserId is required" });
    }
    if (reportedUserId === req.userId) {
      return res.status(400).json({ error: "You cannot report yourself" });
    }
    if (typeof reason !== "string" || !(REASONS as readonly string[]).includes(reason)) {
      return res.status(400).json({ error: `reason must be one of ${REASONS.join(", ")}` });
    }
    if (details !== undefined && (typeof details !== "string" || details.length > 1000)) {
      return res.status(400).json({ error: "details must be at most 1000 characters" });
    }
    if (chatId !== undefined && typeof chatId !== "string") {
      return res.status(400).json({ error: "chatId must be a string" });
    }
    const reported = await prisma.user.findUnique({
      where: { id: reportedUserId },
      select: { id: true },
    });
    if (!reported) return res.status(404).json({ error: "Reported user not found" });
    if (chatId) {
      const member = await prisma.chatMember.findFirst({
        where: { chatId, userId: req.userId },
      });
      if (!member) return res.status(403).json({ error: "Not a member of that chat" });
    }
    const report = await prisma.report.create({
      data: {
        reporterId: req.userId!,
        reportedUserId,
        reason,
        details: details?.trim() ? details.trim() : null,
        chatId: chatId ?? null,
        status: "open",
      },
      select: { id: true, status: true, createdAt: true },
    });
    return res.status(201).json({ ok: true, report });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

export default router;
