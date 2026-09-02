import { Response } from "express";`nimport { Router, Response } from "express";
import { authenticate, AuthRequest } from "../middleware/auth";
import { PrismaClient } from "@prisma/client";

const router = Router();
const prisma = new PrismaClient();

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{1F900}-\u{1F9FF}]/u;

router.get("/me", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const since = new Date(Date.now() - 30 * 86400000);
    const msgs = await prisma.message.findMany({
      where: { senderId: req.userId, createdAt: { gte: since }, deletedForEveryone: false },
      select: { text: true, createdAt: true, chatId: true, type: true },
      orderBy: { createdAt: "asc" },
      take: 2000,
    });

    const texts = msgs.map((m) => m.text || "");
    const avgLen = texts.length ? texts.reduce((a, t) => a + t.length, 0) / texts.length : 0;
    const emojiRate = texts.length ? texts.filter((t) => EMOJI_RE.test(t)).length / texts.length : 0;
    let responseTimes: number[] = [];
    for (let i = 1; i < msgs.length; i++) {
      const gap = new Date(msgs[i].createdAt).getTime() - new Date(msgs[i - 1].createdAt).getTime();
      if (gap > 0 && gap < 3600000) responseTimes.push(gap / 1000);
    }
    const avgResponse = responseTimes.length ? responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length : 0;

    const hourBuckets = new Array(24).fill(0);
    for (const m of msgs) hourBuckets[new Date(m.createdAt).getHours()]++;
    const peakHour = hourBuckets.indexOf(Math.max(...hourBuckets));

    const activeDays = new Set(msgs.map((m) => new Date(m.createdAt).toDateString())).size;
    const engagement = Math.min(1, activeDays / 30);

    // Churn heuristic
    let churn = 0;
    if (avgResponse > 1800) churn += 0.25;
    if (avgLen < 20) churn += 0.15;
    if (emojiRate < 0.08) churn += 0.1;
    if (engagement < 0.3) churn += 0.35;
    if (msgs.length < 10) churn += 0.15;
    churn = Math.min(churn, 1);

    const traits: string[] = [];
    if (avgResponse && avgResponse < 60) traits.push("Fast Responder");
    if (avgLen > 120) traits.push("Detailed Communicator");
    if (emojiRate > 0.4) traits.push("Expressive");
    if (engagement > 0.7) traits.push("Highly Active");
    if (!traits.length) traits.push("Balanced Communicator");

    const recs: string[] = [];
    if (churn > 0.5) recs.push("Engagement low — try starting a group or ghost room conversation.");
    if (engagement < 0.3) recs.push("Set a daily reminder to check in with friends.");
    if (traits.includes("Fast Responder")) recs.push("You'd make a great beta tester for realtime features.");

    return res.json({
      window: "30d",
      totals: { messages: msgs.length, activeDays },
      pattern: {
        avgMessageLength: Math.round(avgLen),
        emojiUsage: Number(emojiRate.toFixed(2)),
        avgResponseSeconds: Math.round(avgResponse),
        peakHour: `${peakHour}:00`,
        engagementScore: Number(engagement.toFixed(2)),
      },
      metrics: {
        churnProbability: Number(churn.toFixed(2)),
        personalityType: traits.join(", "),
        sentimentTrend: "n/a",
      },
      recommendations: recs,
    });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/dnd", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const minutes = Math.min(Math.max(Number(req.body.minutes) || 0, 0), 1440);
    await prisma.user.update({
      where: { id: req.userId! },
      data: { dndUntil: minutes ? new Date(Date.now() + minutes * 60000) : null },
    });
    return res.json({ dndUntil: minutes ? new Date(Date.now() + minutes * 60000) : null });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

export default router;

