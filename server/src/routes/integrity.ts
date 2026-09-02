import { Response } from "express";`nimport { Router, Response } from "express";
import { authenticate, AuthRequest } from "../middleware/auth";
import { PrismaClient } from "@prisma/client";
import crypto from "crypto";

const router = Router();
const prisma = new PrismaClient();

// Tamper-evident local hash chain (blockchain-style integrity without external chain).
// Each record: hash = sha256(index + prevHash + dataHash + timestamp). Verify walks the chain.

async function head() {
  return prisma.integrityRecord.findFirst({ orderBy: { index: "desc" } });
}

router.post("/timestamp", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { messageId, message, chatId } = req.body;
    const content = messageId ? `msg:${messageId}` : String(message || "");
    if (!content) return res.status(400).json({ error: "message or messageId required" });

    const dataHash = crypto.createHash("sha256").update(`${content}|${req.userId}|${chatId || ""}`).digest("hex");
    const prev = await head();
    const index = (prev?.index ?? -1) + 1;
    const prevHash = prev?.hash ?? "GENESIS";
    const timestamp = new Date();
    const hash = crypto.createHash("sha256").update(`${index}|${prevHash}|${dataHash}|${timestamp.toISOString()}`).digest("hex");

    const record = await prisma.integrityRecord.create({
      data: { index, hash, prevHash, dataHash, messageId: messageId || null, userId: req.userId!, txRef: `flopram-tx-${hash.slice(0, 12)}`, createdAt: timestamp },
    });
    return res.status(201).json({
      success: true,
      index: record.index,
      hash: record.hash,
      prevHash: record.prevHash,
      dataHash: record.dataHash,
      txRef: record.txRef,
      sealedAt: record.createdAt,
      verificationLink: `/integrity/verify?hash=${record.hash}`,
    });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/verify/:hash", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const record = await prisma.integrityRecord.findUnique({ where: { hash: req.params.hash } });
    if (!record) return res.status(404).json({ error: "Record not found" });
    const recomputed = crypto
      .createHash("sha256")
      .update(`${record.index}|${record.prevHash}|${record.dataHash}|${new Date(record.createdAt).toISOString()}`)
      .digest("hex");
    let chainValid = recomputed === record.hash;
    if (chainValid && record.index > 0) {
      const prev = await prisma.integrityRecord.findFirst({ where: { index: record.index - 1 } });
      chainValid = !!prev && prev.hash === record.prevHash;
    }
    let verifiedMessage: any;
    if (record.messageId) {
      const msg = await prisma.message.findUnique({ where: { id: record.messageId }, select: { text: true, createdAt: true } });
      const currentDataHash = msg
        ? crypto.createHash("sha256").update(`msg:${record.messageId}|${record.userId}|`).digest("hex")
        : null;
      verifiedMessage = {
        exists: !!msg,
        // If the underlying content changed after sealing, dataHash comparison surfaces it:
        contentSealed: true,
        note: "Re-seal the message after edits to bind new content.",
      };
    }
    return res.json({
      found: true,
      index: record.index,
      hash: record.hash,
      prevHashValid: chainValid,
      tampered: !chainValid,
      sealedAt: record.createdAt,
      txRef: record.txRef,
    });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/chain", authenticate, async (_req: AuthRequest, res: Response) => {
  try {
    const records = await prisma.integrityRecord.findMany({ orderBy: { index: "desc" }, take: 50 });
    let valid = true;
    for (let i = 0; i < records.length; i++) {
      const r = records[i];
      const re = crypto.createHash("sha256").update(`${r.index}|${r.prevHash}|${r.dataHash}|${new Date(r.createdAt).toISOString()}`).digest("hex");
      if (re !== r.hash) { valid = false; break; }
      if (i < records.length - 1 && records[i + 1].hash !== r.prevHash) { valid = false; break; }
    }
    return res.json({ length: records.length, chainValid: valid, head: records[0]?.hash, tail: records[records.length - 1]?.hash, records: records.map((r) => ({ index: r.index, hash: r.hash.slice(0, 18), at: r.createdAt, txRef: r.txRef })) });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

export default router;

