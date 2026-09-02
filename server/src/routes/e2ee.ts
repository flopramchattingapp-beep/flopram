import { Router } from "express";
import { Response } from "express";
import nodeCrypto from "crypto";
import { PrismaClient } from "@prisma/client";
import { authenticate, AuthRequest } from "../middleware/auth";

const router = Router();
const prisma = new PrismaClient();

// === Crypto primitives ===

function generateX25519KeyPair() {
  const { publicKey, privateKey } = nodeCrypto.generateKeyPairSync("x25519", {
    publicKeyEncoding: { type: "spki", format: "der" },
    privateKeyEncoding: { type: "pkcs8", format: "der" },
  });
  return {
    publicKey: publicKey.toString("base64"),
    privateKey: privateKey.toString("base64"),
  };
}

function ecdhAgree(privateKeyDer: Buffer, publicKeyDer: Buffer): Buffer {
  const privKey = nodeCrypto.createPrivateKey({ key: privateKeyDer, format: "der", type: "pkcs8" });
  const pubKey = nodeCrypto.createPublicKey({ key: publicKeyDer, format: "der", type: "spki" });
  return Buffer.concat([nodeCrypto.diffieHellman({ privateKey: privKey, publicKey: pubKey }) as any]);
}

function hkdf(ikm: Buffer, salt: Buffer, info: Buffer, length: number): Buffer {
  return Buffer.from(nodeCrypto.hkdfSync("sha256", ikm, salt, info, length) as any);
}

function deriveMessageKeys(chainKey: Buffer) {
  return {
    messageKey: hkdf(chainKey, Buffer.alloc(0), Buffer.from("message"), 32),
    nextChainKey: hkdf(chainKey, Buffer.alloc(0), Buffer.from("chain"), 32),
  };
}

function aesEncrypt(key: Buffer, plaintext: string, associatedData?: Buffer) {
  const iv = nodeCrypto.randomBytes(12);
  const cipher = nodeCrypto.createCipheriv("aes-256-gcm", key, iv);
  if (associatedData) cipher.setAAD(associatedData);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return { iv: iv.toString("base64"), ciphertext: Buffer.concat([encrypted, cipher.getAuthTag()]).toString("base64") };
}

function aesDecrypt(key: Buffer, ivB64: string, ctB64: string, associatedData?: Buffer) {
  const iv = Buffer.from(ivB64, "base64");
  const combined = Buffer.from(ctB64, "base64");
  const tag = combined.subarray(combined.length - 16);
  const encrypted = combined.subarray(0, combined.length - 16);
  const decipher = nodeCrypto.createDecipheriv("aes-256-gcm", key, iv);
  if (associatedData) decipher.setAAD(associatedData);
  decipher.setAuthTag(tag);
  return decipher.update(encrypted, undefined, "utf8") + decipher.final("utf8");
}

function x3dhAgree(
  identityKeyPair: { publicKey: string; privateKey: string },
  signedPreKeyPair: { publicKey: string; privateKey: string },
  oneTimePreKeyPair: { publicKey: string; privateKey: string },
  remoteIdentityKey: string,
  remoteSignedPreKey: string,
  remoteSignedPreKeySig: string,
  remoteOneTimePreKey: string,
) {
  const identityPriv = Buffer.from(identityKeyPair.privateKey, "base64");
  const oneTimePriv = Buffer.from(oneTimePreKeyPair.privateKey, "base64");
  const remoteIdentity = Buffer.from(remoteIdentityKey, "base64");
  const remoteSigned = Buffer.from(remoteSignedPreKey, "base64");
  const remoteOneTime = Buffer.from(remoteOneTimePreKey, "base64");

  // DH1 = DH(IK_A, SPK_B)
  const dh1 = ecdhAgree(identityPriv, remoteSigned);
  // DH2 = DH(EK_A, IK_B)
  const dh2 = ecdhAgree(oneTimePriv, remoteIdentity);
  // DH3 = DH(EK_A, SPK_B)
  const dh3 = ecdhAgree(oneTimePriv, remoteSigned);
  // DH4 = DH(EK_A, OPK_B)
  const dh4 = ecdhAgree(oneTimePriv, remoteOneTime);

  return hkdf(Buffer.concat([dh1, dh2, dh3, dh4]), Buffer.alloc(32), Buffer.from("X3DH"), 32);
}

// === Routes ===

// Get/ensure own key bundle
router.get("/keys/bundle", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    let identityKey = await prisma.userIdentityKey.findUnique({ where: { userId } });
    if (!identityKey) {
      const pair = generateX25519KeyPair();
      identityKey = await prisma.userIdentityKey.create({
        data: { userId, publicKey: pair.publicKey, privateKey: pair.privateKey },
      });
    }
    let signedPreKey = await prisma.userSignedPreKey.findFirst({ where: { userId }, orderBy: { keyId: "desc" } });
    if (!signedPreKey) {
      const spkPair = generateX25519KeyPair();
      signedPreKey = await prisma.userSignedPreKey.create({
        data: { userId, keyId: 1, publicKey: spkPair.publicKey, privateKey: spkPair.privateKey, signature: "" },
      });
    }
    let oneTimePreKey = await prisma.userPreKey.findFirst({ where: { userId, usedAt: null }, orderBy: { keyId: "asc" } });
    if (!oneTimePreKey) {
      const otpkPair = generateX25519KeyPair();
      oneTimePreKey = await prisma.userPreKey.create({
        data: { userId, keyId: 1, publicKey: otpkPair.publicKey, privateKey: otpkPair.privateKey },
      });
    }
    res.json({
      identityKey: identityKey.publicKey,
      signedPreKey: { keyId: signedPreKey.keyId, publicKey: signedPreKey.publicKey, signature: signedPreKey.signature },
      oneTimePreKey: { keyId: oneTimePreKey.keyId, publicKey: oneTimePreKey.publicKey },
    });
  } catch (err: any) {
    console.error("Get key bundle error:", err);
    res.status(500).json({ error: err.message });
  }
});

// Get another user's key bundle (auto-creates if missing)
router.get("/keys/bundle/:userId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const targetUserId = (req.params.userId as string);

    // Ensure target user has keys
    let identityKey = await prisma.userIdentityKey.findUnique({ where: { userId: targetUserId } });
    if (!identityKey) {
      const pair = generateX25519KeyPair();
      identityKey = await prisma.userIdentityKey.create({ data: { userId: targetUserId, publicKey: pair.publicKey, privateKey: pair.privateKey } });
    }

    let signedPreKey = await prisma.userSignedPreKey.findFirst({ where: { userId: targetUserId }, orderBy: { keyId: "desc" } });
    if (!signedPreKey) {
      const spkPair = generateX25519KeyPair();
      signedPreKey = await prisma.userSignedPreKey.create({ data: { userId: targetUserId, keyId: 1, publicKey: spkPair.publicKey, privateKey: spkPair.privateKey, signature: "" } });
    }

    let oneTimePreKey = await prisma.userPreKey.findFirst({ where: { userId: targetUserId, usedAt: null }, orderBy: { keyId: "asc" } });
    if (!oneTimePreKey) {
      const otpkPair = generateX25519KeyPair();
      oneTimePreKey = await prisma.userPreKey.create({ data: { userId: targetUserId, keyId: 1, publicKey: otpkPair.publicKey, privateKey: otpkPair.privateKey } });
    }

    await prisma.userPreKey.update({ where: { id: oneTimePreKey.id }, data: { usedAt: new Date() } });

    res.json({
      identityKey: identityKey.publicKey,
      signedPreKey: { keyId: signedPreKey.keyId, publicKey: signedPreKey.publicKey, signature: signedPreKey.signature },
      oneTimePreKey: { keyId: oneTimePreKey.keyId, publicKey: oneTimePreKey.publicKey },
    });
  } catch (err: any) {
    console.error("Get user key bundle error:", err);
    res.status(500).json({ error: err.message });
  }
});

// Publish one-time prekeys
router.post("/keys/prekeys", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const { prekeys } = req.body;
    if (!Array.isArray(prekeys) || prekeys.length === 0) {
      return res.status(400).json({ error: "prekeys array required" });
    }
    const lastKey = await prisma.userPreKey.findFirst({ where: { userId }, orderBy: { keyId: "desc" } });
    const startKeyId = (lastKey?.keyId || 0) + 1;
    await prisma.userPreKey.createMany({
      data: prekeys.map((pk: any, i: number) => ({
        userId, keyId: startKeyId + i, publicKey: pk.publicKey, privateKey: pk.privateKey,
      })),
    });
    res.json({ count: prekeys.length });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get my unused prekeys
router.get("/keys/prekeys", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const prekeys = await prisma.userPreKey.findMany({
      where: { userId: req.userId!, usedAt: null },
      select: { keyId: true, publicKey: true },
      orderBy: { keyId: "asc" },
    });
    res.json({ prekeys, count: prekeys.length });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Rotate signed prekey
router.post("/keys/signed-prekey", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const pair = generateX25519KeyPair();
    const last = await prisma.userSignedPreKey.findFirst({ where: { userId }, orderBy: { keyId: "desc" } });
    const keyId = (last?.keyId || 0) + 1;
    const spk = await prisma.userSignedPreKey.create({
      data: { userId, keyId, publicKey: pair.publicKey, privateKey: pair.privateKey, signature: "" },
    });
    res.json({ keyId: spk.keyId, publicKey: spk.publicKey, signature: spk.signature });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get session with remote user
router.get("/sessions/:remoteUserId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const session = await prisma.userSession.findFirst({
      where: { userId: req.userId!, remoteUserId: (remoteUserId as string) },
    });
    res.json(session);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create/update session with remote user
router.put("/sessions/:remoteUserId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const remoteUserId = (req.params.remoteUserId as string);
    const {
      rootKey,
      chainKeySender,
      chainKeyReceiver,
      senderRatchetKey,
      receiverRatchetKey,
      senderMessageNumber,
      receiverMessageNumber,
      previousCounter,
      sessionId,
    } = req.body;

    const session = await prisma.userSession.upsert({
      where: {
        userId_sessionId_remoteUserId: { userId, sessionId: sessionId || 0, remoteUserId },
      },
      create: {
        userId, sessionId: sessionId || 0, remoteUserId,
        rootKey, chainKeySender, chainKeyReceiver,
        senderRatchetKey: senderRatchetKey || "",
        receiverRatchetKey: receiverRatchetKey || "",
        senderMessageNumber: senderMessageNumber || 0,
        receiverMessageNumber: receiverMessageNumber || 0,
        previousCounter: previousCounter || 0,
      },
      update: {
        rootKey, chainKeySender, chainKeyReceiver,
        senderRatchetKey, receiverRatchetKey,
        senderMessageNumber, receiverMessageNumber, previousCounter,
      },
    });
    res.json(session);
  } catch (err: any) {
    console.error("Session upsert error:", err);
    res.status(500).json({ error: err.message });
  }
});

// Delete session
router.delete("/sessions/:remoteUserId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    await prisma.userSession.deleteMany({ where: { userId: req.userId!, remoteUserId: (remoteUserId as string) } });
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Derive shared secret via ECDH with remote user's identity key
router.post("/shared-secret/:remoteUserId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const remoteUserId = (req.params.remoteUserId as string);

    const myKey = await prisma.userIdentityKey.findUnique({ where: { userId } });
    const remoteKey = await prisma.userIdentityKey.findUnique({ where: { userId: remoteUserId } });
    if (!myKey || !remoteKey) return res.status(404).json({ error: "Missing identity keys" });

    // Compute shared secret
    const myPriv = Buffer.from(myKey.privateKey, "base64");
    const remotePub = Buffer.from(remoteKey.publicKey, "base64");
    const sharedSecret = ecdhAgree(myPriv, remotePub);

    // Store in session
    const existing = await prisma.userSession.findFirst({ where: { userId, remoteUserId } });
    if (existing) {
      await prisma.userSession.update({ where: { id: existing.id }, data: { rootKey: sharedSecret.toString("base64") } });
    } else {
      await prisma.userSession.create({
        data: {
          userId, sessionId: 0, remoteUserId,
          rootKey: sharedSecret.toString("base64"),
          chainKeySender: "", chainKeyReceiver: "",
          senderRatchetKey: "", receiverRatchetKey: "",
          senderMessageNumber: 0, receiverMessageNumber: 0, previousCounter: 0,
        },
      });
    }

    res.json({ ok: true });
  } catch (err: any) {
    console.error("Shared secret error:", err);
    res.status(500).json({ error: err.message });
  }
});

// Encrypt a message using shared secret
router.post("/encrypt", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const { remoteUserId, plaintext } = req.body;

    const session = await prisma.userSession.findFirst({ where: { userId, remoteUserId, sessionId: 0 } });
    if (!session) return res.status(404).json({ error: "No session. Call /shared-secret first." });

    const rootKey = Buffer.from(session.rootKey, "base64");
    const msgNum = session.senderMessageNumber;
    const msgNumBuf = Buffer.alloc(4);
    msgNumBuf.writeUInt32BE(msgNum);

    // Derive unique message key: HKDF(rootKey, msgNum, "msg", 32)
    const messageKey = hkdf(rootKey, msgNumBuf, Buffer.from("msg"), 32);
    const { iv, ciphertext } = aesEncrypt(messageKey, plaintext);

    // Update sender counter
    await prisma.userSession.update({ where: { id: session.id }, data: { senderMessageNumber: msgNum + 1 } });

    res.json({ ciphertext, iv, keyId: msgNum });
  } catch (err: any) {
    console.error("Encrypt error:", err);
    res.status(500).json({ error: err.message });
  }
});

// Decrypt a message using shared secret
router.post("/decrypt", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const { remoteUserId, ciphertext, iv, keyId } = req.body;

    const session = await prisma.userSession.findFirst({ where: { userId, remoteUserId, sessionId: 0 } });
    if (!session) return res.status(404).json({ error: "No session. Call /shared-secret first." });

    const rootKey = Buffer.from(session.rootKey, "base64");
    const msgNumBuf = Buffer.alloc(4);
    msgNumBuf.writeUInt32BE(keyId);

    const messageKey = hkdf(rootKey, msgNumBuf, Buffer.from("msg"), 32);
    const plaintext = aesDecrypt(messageKey, iv, ciphertext);

    res.json({ plaintext });
  } catch (err: any) {
    console.error("Decrypt error:", err);
    res.status(500).json({ error: err.message });
  }
});

// Get sender key for group
router.get("/sender-keys/:groupId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const sk = await prisma.userSenderKey.findUnique({
      where: { userId_groupId: { userId: req.userId!, groupId: (groupId as string) } },
    });
    res.json(sk);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Set sender key for group
router.post("/sender-keys", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { groupId, senderKey } = req.body;
    const sk = await prisma.userSenderKey.upsert({
      where: { userId_groupId: { userId: req.userId!, groupId } },
      create: { userId: req.userId!, groupId, senderKey },
      update: { senderKey },
    });
    res.json(sk);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;