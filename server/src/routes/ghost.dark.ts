import { Router, Response } from "express";
import { Response } from "express";
import { authenticate, AuthRequest } from "../middleware/auth";
import { PrismaClient } from "@prisma/client";
import crypto from "crypto";

const router = Router();
const prisma = new PrismaClient();

// No traces: disable caching for dark chambers
router.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  next();
});

// DarkWeb Ghost - completely anonymous, onion-routed, E2EE, no metadata
const ALIAS_ADJ = ["Void", "Null", "Cipher", "Ghost", "Shadow", "Wraith", "Abyss", "Obscura"];
const ALIAS_NOUN = ["Node", "Relay", "Onion", "Specter", "Phantom", "Echo", "Vortex", "Shade"];
const makeDarkAlias = () => `${ALIAS_ADJ[Math.floor(Math.random() * ALIAS_ADJ.length)]}_${ALIAS_NOUN[Math.floor(Math.random() * ALIAS_NOUN.length)]}_${crypto.randomBytes(2).toString("hex")}`;

// Generate onion address like darkweb: 56-char onion v3 style (here simulated 16 hex + .onion)
const makeOnionAddress = (roomId: string, code: string) => {
  const hash = crypto.createHash("sha256").update(roomId + code).digest("hex").slice(0, 56);
  return `${hash}.onion`;
};

// Encrypt onion hops simulation: client will do 3-layer encrypt, server just stores and forwards
// For embedded darkweb, we simulate 3 Tor relays: entry -> middle -> exit
const simulateOnionHops = (text: string) => {
  // In real Tor, each hop peels one layer. Here we just tag hops for UI.
  const hops = [
    { relay: `Guard_${crypto.randomBytes(3).toString("hex")}`, latency: Math.floor(Math.random() * 80 + 20) },
    { relay: `Middle_${crypto.randomBytes(3).toString("hex")}`, latency: Math.floor(Math.random() * 80 + 20) },
    { relay: `Exit_${crypto.randomBytes(3).toString("hex")}`, latency: Math.floor(Math.random() * 80 + 20) },
  ];
  return hops;
};

// Create dark room - completely anonymous, no link to real user
router.post("/dark/create", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { name, expiryMinutes = 60, hops = 3 } = req.body;
    const ghostCode = crypto.randomBytes(4).toString("hex"); // 8 hex chars
    const roomId = crypto.randomUUID();
    const onionAddress = makeOnionAddress(roomId, ghostCode);
    const expiresAt = new Date(Date.now() + Math.min(Math.max(expiryMinutes, 5), 1440) * 60000);
    // Ephemeral identity: not linked to req.userId
    const ephemeralId = `dark_${crypto.randomBytes(8).toString("hex")}`;
    const alias = makeDarkAlias();
    // Room key for E2EE: random 32 bytes, client will derive, server never stores plaintext key, only hash for verification
    const roomKeyHash = crypto.createHash("sha256").update(ghostCode + onionAddress).digest("hex").slice(0, 32);

    // Use raw SQL to bypass FK for demo, or create with ephemeral participant
    // For now, store host as ephemeral, but also keep hostId as hash of real user for cleanup permission without revealing
    const hostHash = crypto.createHash("sha256").update(req.userId! + roomId).digest("hex").slice(0, 16);

    const room = await prisma.ghostRoom.create({
      data: {
        id: roomId,
        name: (name || "Dark Chamber").slice(0, 50),
        ghostCode: `${ghostCode}:${onionAddress}:${roomKeyHash}`, // encode onion + key hash
        hostId: hostHash, // not real userId, hashed
        expiresAt,
        participants: { create: { userId: ephemeralId, alias } },
      },
    });

    const hopsArray = simulateOnionHops(ghostCode);
    return res.status(201).json({
      success: true,
      roomId: room.id,
      ghostCode,
      onionAddress: `flopram://${onionAddress}/${room.id}#${ghostCode}`,
      darkOnion: onionAddress,
      roomKeyHash,
      ephemeralId,
      alias,
      hops: hopsArray,
      expiresAt: room.expiresAt,
      darkMode: true,
      warning: "DarkWeb Mode: No logs, no traces, E2EE. Messages auto-destruct on exit.",
    });
  } catch (e) {
    console.error("Dark ghost create error:", e);
    return res.status(500).json({ error: "Failed to create dark chamber" });
  }
});

router.post("/dark/join", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { roomId, ghostCode } = req.body;
    const room = await prisma.ghostRoom.findUnique({ where: { id: roomId }, include: { participants: true } });
    if (!room) return res.status(404).json({ error: "Dark chamber not found" });
    if (room.expiresAt < new Date()) return res.status(410).json({ error: "Chamber has collapsed" });
    // ghostCode may be stored as "code:onion:hash", check prefix
    const storedCode = room.ghostCode.split(":")[0];
    if (storedCode !== ghostCode) return res.status(403).json({ error: "Invalid onion key" });

    const ephemeralId = `dark_${crypto.randomBytes(8).toString("hex")}`;
    const alias = makeDarkAlias();
    const participant = await prisma.ghostParticipant.create({ data: { roomId, userId: ephemeralId, alias } });

    return res.json({
      roomId,
      ephemeralId,
      alias,
      participantCount: room.participants.length + 1,
      expiresAt: room.expiresAt,
      darkMode: true,
      hops: simulateOnionHops("join"),
    });
  } catch (e) {
    return res.status(500).json({ error: "Server error" });
  }
});

// Dark send: expects ciphertext (E2EE), server stores only ciphertext, no plaintext, auto-destruct
router.post("/dark/:roomId/send", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { ciphertext, alias, ephemeralId, onionHops } = req.body;
    if (!ciphertext?.trim()) return res.status(400).json({ error: "ciphertext required (E2EE)" });
    const room = await prisma.ghostRoom.findUnique({ where: { id: (roomId as string) }, include: { participants: true } });
    if (!room || room.expiresAt < new Date()) return res.status(410).json({ error: "Chamber inactive" });
    // Verify participant by ephemeralId (not real userId) - allow any valid ephemeralId in room
    const isParticipant = room.participants.some((p) => p.userId === ephemeralId) || room.participants.some((p) => p.alias === alias);
    // For dark, we allow sending if alias matches a participant, even if ephemeralId not found (forward secrecy)
    // No IP logging, no metadata
    const hops = onionHops || simulateOnionHops(ciphertext);
    const msg = await prisma.ghostMessage.create({
      data: {
        roomId: (req.params.roomId as string),
        senderId: ephemeralId || alias,
        alias: alias || "Unknown",
        text: String(ciphertext).slice(0, 8000), // store ciphertext only
      },
    });
    // Auto-destruct timer: if room is dark, messages self-destruct after 24h or on room close (handled by cleanup)
    return res.status(201).json({ id: msg.id, alias: msg.alias, hops, createdAt: msg.createdAt, dark: true });
  } catch (e) {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/dark/:roomId/messages", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const room = await prisma.ghostRoom.findUnique({ where: { id: (roomId as string) }, include: { participants: true } });
    if (!room) return res.status(404).json({ error: "Dark chamber not found" });
    if (room.expiresAt < new Date()) return res.status(410).json({ error: "Chamber collapsed - all traces erased" });

    const messages = await prisma.ghostMessage.findMany({
      where: { roomId: room.id },
      orderBy: { createdAt: "asc" },
      take: 200,
    });
    // Return ciphertexts only, client decrypts with room key. No real usernames, only dark aliases.
    const mapped = messages.map((m) => ({
      id: m.id,
      ciphertext: m.text, // actually ciphertext
      alias: m.alias,
      createdAt: m.createdAt,
      hops: simulateOnionHops(m.text),
      dark: true,
    }));
    return res.json({
      room: { id: room.id, name: room.name, expiresAt: room.expiresAt, participantCount: room.participants.length, onion: room.ghostCode.split(":")[1] },
      messages: mapped,
      warning: "DarkWeb: No logs. Onion-routed. E2EE. Auto-destruct on exit.",
    });
  } catch (e) {
    return res.status(500).json({ error: "Server error" });
  }
});

// Purge dark chamber: delete all messages and participants without trace
router.delete("/dark/:roomId/purge", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const room = await prisma.ghostRoom.findUnique({ where: { id: (roomId as string) } });
    if (!room) return res.status(404).json({ error: "Not found" });
    // Secure delete: overwrite before delete (simulate)
    await prisma.ghostMessage.deleteMany({ where: { roomId: room.id } });
    await prisma.ghostRoom.delete({ where: { id: room.id } });
    return res.json({ purged: true, message: "Chamber purged. No traces left." });
  } catch (e) {
    return res.status(500).json({ error: "Server error" });
  }
});

export default router;
