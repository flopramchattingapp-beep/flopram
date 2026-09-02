import { Router, Response } from "express";
import { Response } from "express";
import { authenticate, AuthRequest } from "../middleware/auth";
import { PrismaClient } from "@prisma/client";
import crypto from "crypto";

const router = Router();
const prisma = new PrismaClient();

const ALIAS_ADJ = ["Silent", "Hidden", "Shadow", "Quiet", "Misty", "Veiled", "Phantom", "Cosmic"];
const ALIAS_NOUN = ["Fox", "Owl", "Wolf", "Raven", "Tiger", "Ghost", "Falcon", "Otter"];
const makeAlias = () => `${ALIAS_ADJ[Math.floor(Math.random() * ALIAS_ADJ.length)]}${ALIAS_NOUN[Math.floor(Math.random() * ALIAS_NOUN.length)]}${Math.floor(Math.random() * 90 + 10)}`;

async function getActiveRoom(roomId: string) {
  const room = await prisma.ghostRoom.findUnique({
    where: { id: roomId },
    include: { participants: true },
  });
  if (!room) return { error: "Room not found", status: 404 as const };
  if (room.expiresAt < new Date()) return { error: "Room has expired", status: 410 as const };
  return { room };
}

router.post("/create", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { name, expiryMinutes } = req.body;
    console.log("Ghost create request:", { name, expiryMinutes });

    const ghostCode = crypto.randomUUID().slice(0, 8);
    const expiresAt = new Date(Date.now() + Math.min(Math.max(expiryMinutes || 60, 5), 1440) * 60000);
    const room = await prisma.ghostRoom.create({
      data: {
        name: (name || "Anonymous Room").slice(0, 50),
        ghostCode,
        hostId: req.userId!,
        expiresAt,
        participants: { create: { userId: req.userId!, alias: makeAlias() } },
      },
    });
    const me = await prisma.ghostParticipant.findUnique({ where: { roomId_userId: { roomId: room.id, userId: req.userId! } } });
    return res.status(201).json({
      success: true,
      roomId: room.id,
      ghostToken: ghostCode,
      joinLink: `/ghost/${room.id}?code=${ghostCode}`,
      expiresAt: room.expiresAt,
      myAlias: me?.alias,
    });
  } catch (error) {
    console.error("Ghost create error:", error);
    return res.status(500).json({ error: "Failed to create ghost room" });
  }
});

router.post("/join", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { roomId, ghostCode } = req.body;
    const r = await getActiveRoom(roomId);
    if (r.error) return res.status(r.status).json({ error: r.error });
    const room = r.room!;
    if (room.ghostCode !== ghostCode) return res.status(403).json({ error: "Invalid ghost code" });
    let me = await prisma.ghostParticipant.findUnique({ where: { roomId_userId: { roomId, userId: req.userId! } } });
    if (!me) {
      me = await prisma.ghostParticipant.create({ data: { roomId, userId: req.userId!, alias: makeAlias() } });
    }
    return res.json({ roomId, myAlias: me.alias, participantCount: room.participants.length, revealed: room.revealed, expiresAt: room.expiresAt });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/:roomId/messages", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const r = await getActiveRoom((req.params.roomId as string));
    if (r.error) return res.status(r.status).json({ error: r.error });
    const room = r.room!;
    const me = await prisma.ghostParticipant.findUnique({ where: { roomId_userId: { roomId: room.id, userId: req.userId! } } });
    if (!me) return res.status(403).json({ error: "Not a participant" });

    const messages = await prisma.ghostMessage.findMany({
      where: { roomId: room.id },
      orderBy: { createdAt: "asc" },
      take: 200,
    });
    const mapped = messages.map((m) => ({
      id: m.id,
      text: m.text,
      mine: m.senderId === req.userId,
      createdAt: m.createdAt,
      alias: room.revealed || m.senderId === req.userId ? m.alias : "Anonymous",
      realUsername: room.revealed ? undefined : null,
    }));
    let identities: any[] | undefined;
    if (room.revealed) {
      const ids = [...new Set(messages.map((m) => m.senderId))];
      const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, username: true, avatar: true } });
      identities = users.map((u) => ({ ...u, alias: room.participants.find((p) => p.userId === u.id)?.alias }));
    }
    return res.json({
      room: { id: room.id, name: room.name, revealed: room.revealed, expiresAt: room.expiresAt, participantCount: room.participants.length },
      myAlias: me.alias,
      messages: mapped,
      identities,
    });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/:roomId/send", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { text } = req.body;
    if (!text?.trim()) return res.status(400).json({ error: "text required" });
    const r = await getActiveRoom((req.params.roomId as string));
    if (r.error) return res.status(r.status).json({ error: r.error });
    const me = await prisma.ghostParticipant.findUnique({ where: { roomId_userId: { roomId: (roomId as string), userId: req.userId! } } });
    if (!me) return res.status(403).json({ error: "Not a participant" });
    const msg = await prisma.ghostMessage.create({
      data: { roomId: (req.params.roomId as string), senderId: req.userId!, alias: me.alias, text: String(text).slice(0, 2000) },
    });
    return res.status(201).json({ id: msg.id, text: msg.text, mine: true, alias: msg.alias, createdAt: msg.createdAt });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/:roomId/reveal", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const room = await prisma.ghostRoom.findUnique({ where: { id: (roomId as string) }, include: { participants: true } });
    if (!room || room.expiresAt < new Date()) return res.status(410).json({ error: "Room inactive" });
    if (!room.participants.some((p) => p.userId === req.userId)) return res.status(403).json({ error: "Not a participant" });
    await prisma.ghostRoom.update({ where: { id: room.id }, data: { revealed: true } });
    const users = await prisma.user.findMany({ where: { id: { in: room.participants.map((p) => p.userId) } }, select: { id: true, username: true, avatar: true } });
    return res.json({ revealed: true, identities: users.map((u) => ({ ...u, alias: room.participants.find((p) => p.userId === u.id)?.alias })) });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/cleanup", authenticate, async (_req: AuthRequest, res: Response) => {
  try {
    const dead = await prisma.ghostRoom.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    return res.json({ removed: dead.count });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

export default router;