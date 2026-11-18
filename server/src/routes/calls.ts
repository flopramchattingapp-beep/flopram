import { Router } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate, AuthRequest } from "../middleware/auth";

const router = Router();
const prisma = new PrismaClient();

// Return short-lived Cloudflare Realtime TURN credentials to authenticated callers.
// The long-lived TURN key remains server-side; only expiring ICE credentials leave the API.
router.post("/ice-servers", authenticate, async (_req: AuthRequest, res) => {
  const keyId = process.env.CLOUDFLARE_TURN_KEY_ID;
  const keyToken = process.env.CLOUDFLARE_TURN_KEY_API_TOKEN;
  if (!keyId || !keyToken) {
    return res.status(503).json({
      error: "Video relay is not configured yet",
      code: "TURN_NOT_CONFIGURED",
    });
  }

  try {
    const response = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${keyToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ttl: 86400 }),
        signal: AbortSignal.timeout(10000),
      }
    );

    if (!response.ok) {
      // Never log provider response bodies or credentials.
      console.error("Cloudflare TURN credential request failed:", response.status);
      return res.status(502).json({ error: "Video relay credentials are temporarily unavailable" });
    }

    const payload = await response.json() as { iceServers?: unknown };
    if (!Array.isArray(payload.iceServers) || payload.iceServers.length === 0) {
      console.error("Cloudflare TURN returned an invalid ICE server configuration");
      return res.status(502).json({ error: "Video relay returned an invalid configuration" });
    }

    res.setHeader("Cache-Control", "no-store");
    return res.json({ iceServers: payload.iceServers, expiresIn: 86400 });
  } catch (error) {
    console.error("Cloudflare TURN credential request failed:", error instanceof Error ? error.message : "unknown error");
    return res.status(502).json({ error: "Video relay credentials are temporarily unavailable" });
  }
});

router.get("/", authenticate, async (req: AuthRequest, res) => {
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

router.delete("/", authenticate, async (req: AuthRequest, res) => {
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
