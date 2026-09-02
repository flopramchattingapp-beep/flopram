import { Response } from "express";`nimport { Router, Response } from "express";
import { authenticate, AuthRequest } from "../middleware/auth";
import { PrismaClient } from "@prisma/client";
import crypto from "crypto";

const router = Router();
const prisma = new PrismaClient();

// Simulated CTF playground — flags verified against known payloads in a SANDBOX.
// No real vulnerability is exposed; this is a training game.

const CHALLENGES: Record<string, any[]> = {
  easy: [
    {
      id: "SQL_INJECTION",
      name: "SQL Injection",
      description: "The sandbox login form is vulnerable. Bypass it.",
      hints: ["Classic auth bypass", "Try admin'-- or ' OR '1'='1"],
      points: 10,
      check: (p: string) => p.includes("admin'--") || (p.includes("' OR '1'='1") && p.includes("--")),
      explanation: "Unsanitized input concatenated into a SQL query let you bypass the WHERE clause.",
    },
    {
      id: "XSS",
      name: "Cross-Site Scripting",
      description: "Inject a script into the sandbox chat renderer.",
      points: 15,
      hints: ["<script> tag", "alert(...)"],
      check: (p: string) => /<script|onerror=|alert\(/i.test(p),
      explanation: "User input rendered as HTML without escaping allowed script execution.",
    },
  ],
  medium: [
    {
      id: "SENSITIVE_DATA",
      name: "Sensitive Data Exposure",
      description: "A fake API key is hidden in a comment response. Find its prefix pattern and submit the secret name.",
      points: 20,
      hints: ["Keys look like sk_live_...", ".env files are sometimes committed"],
      check: (p: string) => /sk_live_|api[_-]?key|\.env/i.test(p),
      explanation: "Hardcoded secrets in client code or committed .env files leak credentials.",
    },
    {
      id: "BROKEN_AUTH",
      name: "Broken Authentication",
      description: "Submit a JWT header that shows you know how tokens are structured (header.payload).",
      points: 25,
      hints: ["eyJ...", "alg:none attack"],
      check: (p: string) => /^eyJ.+\.eyJ/.test(p.trim()) || /alg.*none/i.test(p),
      explanation: "Forged or alg-downgraded JWTs break session integrity when signatures aren't verified.",
    },
  ],
  hard: [
    {
      id: "SSRF",
      name: "Server-Side Request Forgery",
      description: "Craft a URL parameter that would make the server fetch its own internal metadata.",
      points: 35,
      hints: ["169.254.169.254", "localhost/internal hostnames"],
      check: (p: string) => /169\.254\.169\.254|localhost[:/]|127\.0\.0\.1|metadata\.google/i.test(p),
      explanation: "Unvalidated server-side fetch targets allow access to internal networks.",
    },
    {
      id: "IDOR",
      name: "Insecure Direct Object Reference",
      description: "Describe the IDOR pattern: accessing another user's resource by changing an identifier.",
      points: 30,
      hints: ["user_id=2 instead of 1", "sequential IDs"],
      check: (p: string) => /user_id=\d+|\/users\/\d+|sequential/i.test(p) && /other|another|increment|\+1|2/i.test(p),
      explanation: "Missing ownership checks on object access let attackers read others' data by iterating IDs.",
    },
  ],
};

router.post("/start", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const difficulty = ["easy", "medium", "hard"].includes(req.body.difficulty) ? req.body.difficulty : "easy";
    const list = CHALLENGES[difficulty];
    const session = await prisma.honeypotSession.create({
      data: { userId: req.userId!, difficulty, flags: [] },
    });
    return res.status(201).json({
      honeypotId: session.id,
      difficulty,
      challenges: list.map((c) => ({ id: c.id, name: c.name, description: c.description, points: c.points, hints: c.hints })),
      instructions: "Capture all flags in this safe sandbox. Nothing here touches real systems.",
    });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/flag", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { honeypotId, vulnerabilityId, payload } = req.body;
    if (!payload || !vulnerabilityId) return res.status(400).json({ error: "vulnerabilityId and payload required" });
    const session = await prisma.honeypotSession.findFirst({ where: { id: honeypotId, userId: req.userId! } });
    if (!session) return res.status(404).json({ error: "Honeypot not found" });

    const all = [...CHALLENGES.easy, ...CHALLENGES.medium, ...CHALLENGES.hard];
    const challenge = all.find((c) => c.id === vulnerabilityId);
    if (!challenge) return res.status(400).json({ error: "Unknown vulnerability" });

    const captured = Array.isArray(session.flags) ? (session.flags as any[]) : [];
    if (captured.some((f) => f.vulnerabilityId === vulnerabilityId)) {
      return res.status(400).json({ success: false, message: "Flag already captured" });
    }

    await prisma.honeypotSession.update({ where: { id: session.id }, data: { attempts: { increment: 1 } } });

    if (challenge.check(String(payload))) {
      const flag = {
        id: crypto.randomUUID(),
        vulnerabilityId,
        points: challenge.points,
        payloadHash: crypto.createHash("sha256").update(String(payload)).digest("hex").slice(0, 16),
        explanation: challenge.explanation,
        capturedAt: new Date().toISOString(),
      };
      const flags = [...captured, flag];
      const list = CHALLENGES[session.difficulty] || [];
      const completed = flags.length >= list.length;
      await prisma.honeypotSession.update({ where: { id: session.id }, data: { flags: flags as any, completed } });
      return res.json({ success: true, message: `Flag captured! +${challenge.points} pts`, flag, totalFlags: flags.length, totalVulnerabilities: list.length, completed });
    }
    return res.json({ success: false, message: "Try again!", hints: challenge.hints });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/leaderboard", authenticate, async (_req: AuthRequest, res: Response) => {
  try {
    const sessions = await prisma.honeypotSession.findMany();
    const users = await prisma.user.findMany({ where: { isAdmin: false, isBanned: false }, select: { id: true, username: true } });
    const board = new Map<string, { username: string; points: number; flags: number }>();
    for (const s of sessions) {
      const u = users.find((x) => x.id === s.userId);
      if (!u) continue;
      const cur = board.get(u.username) || { username: u.username, points: 0, flags: 0 };
      const fl = Array.isArray(s.flags) ? (s.flags as any[]) : [];
      cur.points += fl.reduce((a, f) => a + (f.points || 0), 0);
      cur.flags += fl.length;
      board.set(u.username, cur);
    }
    return res.json({ leaderboard: [...board.values()].sort((a, b) => b.points - a.points).slice(0, 20) });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

export default router;

