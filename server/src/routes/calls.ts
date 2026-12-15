import { Router } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate, AuthRequest } from "../middleware/auth";

const router = Router();
const prisma = new PrismaClient();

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

// 4.4.5 — REST call endpoints. Calling itself stays Socket.IO signalling +
// WebRTC (see server/src/sockets/index.ts); these routes exist so clients
// get clear 4xx validation errors and a durable Call row instead of the old
// route-level 404. They never return 404: an unknown callId is a 400.
// NOTE: callee socket availability is NOT observable from REST — the socket
// layer emits "incoming-call" to the callee or "call-unavailable" back to
// the caller, so /offer returns calleeOnline: null. A future step could
// share the online-users map with this router.

router.post("/offer", authenticate, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const { calleeId, chatId, type } = req.body || {};
    if (!calleeId || !chatId) return res.status(400).json({ error: "calleeId and chatId required" });
    if (calleeId === userId) return res.status(400).json({ error: "cannot call yourself" });
    const callee = await prisma.user.findUnique({ where: { id: calleeId }, select: { id: true } });
    if (!callee) return res.status(400).json({ error: "callee not found" });
    const chat = await prisma.chat.findFirst({
      where: { id: chatId, members: { some: { userId } } },
      select: { id: true },
    });
    if (!chat) return res.status(400).json({ error: "chat not found" });
    const call = await prisma.call.create({
      data: {
        type: type === "video" ? "video" : "voice",
        status: "missed",
        callerId: userId,
        calleeId,
        chatId,
      },
    });
    return res.status(201).json({ call, calleeOnline: null });
  } catch (err) {
    console.error("Failed to create call offer:", err);
    return res.status(500).json({ error: "Failed to create call offer" });
  }
});

router.post("/answer", authenticate, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const { callId } = req.body || {};
    if (!callId) return res.status(400).json({ error: "callId required" });
    const call = await prisma.call.findUnique({ where: { id: callId } });
    if (!call) return res.status(400).json({ error: "call not found" });
    if (call.calleeId !== userId && call.callerId !== userId) {
      return res.status(403).json({ error: "not a participant of this call" });
    }
    if (call.status !== "answered") {
      await prisma.call.update({ where: { id: callId }, data: { status: "answered" } });
    }
    const updated = await prisma.call.findUnique({ where: { id: callId } });
    return res.json({ call: updated });
  } catch (err) {
    console.error("Failed to answer call:", err);
    return res.status(500).json({ error: "Failed to answer call" });
  }
});

router.post("/end", authenticate, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const { callId, duration } = req.body || {};
    if (!callId) return res.status(400).json({ error: "callId required" });
    const call = await prisma.call.findUnique({ where: { id: callId } });
    if (!call) return res.status(400).json({ error: "call not found" });
    if (call.calleeId !== userId && call.callerId !== userId) {
      return res.status(403).json({ error: "not a participant of this call" });
    }
    // Mirror the socket end-call handler: a call that was never answered
    // stays "missed" (with its duration untouched); an answered call keeps
    // its status and records the duration.
    if (call.status !== "missed") {
      await prisma.call.update({
        where: { id: callId },
        data: { duration: typeof duration === "number" ? duration : 0 },
      });
    }
    const updated = await prisma.call.findUnique({ where: { id: callId } });
    return res.json({ call: updated });
  } catch (err) {
    console.error("Failed to end call:", err);
    return res.status(500).json({ error: "Failed to end call" });
  }
});

router.get("/turn", authenticate, async (req: AuthRequest, res) => {
  // 4.4.6 — managed TURN (redesign-backend-web-audit §1.1/§4, plan §5).
  // The native client already fetches this route (FlopramCallManager
  // refreshManagedTurnServers / parseTurnServers) and the web client falls
  // back to public openrelay TURN while it 404s. Credentials are minted
  // server-side from Cloudflare Realtime TURN and are short-lived (1h);
  // nothing TURN-related is hard-coded here.
  //
  // Required Render env (declared as dashboard-managed values in render.yaml;
  // the deploy owner must provide both values in the Render dashboard):
  //   CLOUDFLARE_TURN_KEY_ID     — Cloudflare Realtime TURN key id
  //   CLOUDFLARE_TURN_API_TOKEN  — Cloudflare API token with Realtime:Edit
  // Without them the route returns 503 { error: "TURN not configured" }
  // and clients keep their public-relay fallback; it never 404s.
  try {
    const keyId = process.env.CLOUDFLARE_TURN_KEY_ID;
    const apiToken = process.env.CLOUDFLARE_TURN_API_TOKEN;
    if (!keyId || !apiToken) {
      return res.status(503).json({ error: "TURN not configured" });
    }
    const ttlSeconds = 3600;
    const response = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ttl: ttlSeconds }),
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!response.ok) {
      console.error("Cloudflare TURN credential request failed:", response.status);
      return res.status(502).json({ error: "TURN provider unavailable" });
    }
    const data: any = await response.json();
    // Cloudflare wraps the servers in result.iceServers; accept a
    // top-level iceServers object/array too so a provider-side shape
    // change degrades to a clear error instead of a broken reply.
    const raw = data?.result?.iceServers ?? data?.iceServers;
    const entries = Array.isArray(raw) ? raw : raw ? [raw] : [];
    const iceServers = entries
      .map((entry: any) => ({
        urls: Array.isArray(entry?.urls) ? entry.urls.filter((u: any) => typeof u === "string") : typeof entry?.urls === "string" ? [entry.urls] : [],
        username: typeof entry?.username === "string" ? entry.username : "",
        credential: typeof entry?.credential === "string" ? entry.credential : "",
      }))
      .filter((s: any) => s.urls.length > 0 && s.username && s.credential);
    if (iceServers.length === 0) {
      console.error("Cloudflare TURN response had no usable iceServers");
      return res.status(502).json({ error: "TURN provider returned no credentials" });
    }
    return res.json({
      iceServers,
      ttl: ttlSeconds,
      expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
    });
  } catch (err) {
    console.error("Failed to mint TURN credentials:", err);
    return res.status(502).json({ error: "TURN provider unavailable" });
  }
});

export default router;

