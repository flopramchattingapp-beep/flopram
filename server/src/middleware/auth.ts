import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { PrismaClient } from "@prisma/client";
import { AuthRequest } from "../types/express";

export type { AuthRequest };

const prisma = new PrismaClient();

interface JwtPayload {
  userId: string;
  jti?: string;
  kind?: string;
}

export const DEFAULT_JWT_SECRET = "development-fallback-secret";

const getJwtSecret = (): string => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      // Fail closed: a hardcoded fallback secret in production would let
      // anyone forge valid session tokens.
      throw new Error("JWT_SECRET is not configured");
    }
    return DEFAULT_JWT_SECRET;
  }
  return secret;
};

// Single pinned algorithm: no downgrade/ confusion attacks via crafted headers.
const JWT_ALGORITHMS: jwt.Algorithm[] = ["HS256"];

export const authenticate = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  // Business API tokens (Settings → Business → API access) authenticate
  // as the owner via X-API-Key. JWT Bearer flow below is unchanged.
  const apiKey = req.headers["x-api-key"];
  if (typeof apiKey === "string" && apiKey.startsWith("flopram_")) {
    try {
      const tokenHash = crypto.createHash("sha256").update(apiKey).digest("hex");
      const rec = await prisma.businessApiToken.findUnique({
        where: { tokenHash },
        include: { user: { select: { id: true, email: true, username: true, isAdmin: true, isBanned: true } } },
      });
      if (!rec) return res.status(401).json({ error: "Invalid API key" });
      if (rec.user.isBanned) return res.status(403).json({ error: "Account restricted" });
      req.userId = rec.user.id;
      req.user = { id: rec.user.id, email: rec.user.email, username: rec.user.username || undefined };
      req.isAdmin = !!rec.user.isAdmin;
      (req as any).apiTokenId = rec.id;
      await prisma.businessApiToken.update({
        where: { id: rec.id },
        data: { lastUsedAt: new Date() },
      }).catch(() => {});
      return next();
    } catch {
      return res.status(401).json({ error: "Invalid API key" });
    }
  }

  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "No token provided" });
  }

  const token = authHeader.split(" ")[1];
  try {
    const decoded = jwt.verify(token, getJwtSecret(), { algorithms: JWT_ALGORITHMS }) as JwtPayload;
    req.userId = decoded.userId;
    // Companion (linked-device) tokens are bound to a DeviceSession row.
    // If the session was revoked/deleted, the token dies with it.
    // Primary tokens carry no jti and keep working as before.
    if (decoded.jti) {
      const session = await prisma.deviceSession.findUnique({
        where: { id: decoded.jti },
        select: { id: true, userId: true },
      }).catch(() => null);
      if (!session || session.userId !== decoded.userId) {
        return res.status(401).json({ error: "Linked device session revoked" });
      }
      req.deviceId = decoded.jti;
    }
    try {
      const u = await prisma.user.findUnique({ where: { id: decoded.userId }, select: { id: true, email: true, username: true, isAdmin: true, isBanned: true } });
      if (u?.isBanned) return res.status(403).json({ error: "Account restricted" });
      if (u) {
        req.user = { id: u.id, email: u.email, username: u.username || undefined };
        req.isAdmin = !!u.isAdmin;
      } else {
        req.user = { id: decoded.userId, email: "user@example.com" };
        req.isAdmin = false;
      }
    } catch {
      req.user = { id: decoded.userId, email: "user@example.com" };
      req.isAdmin = false;
    }
    next();
  } catch {
    return res.status(401).json({ error: "Invalid token" });
  }
};

export const generateToken = (userId: string): string => {
  return jwt.sign({ userId }, getJwtSecret(), {
    expiresIn: 7 * 24 * 60 * 60,
  });
};

export const generateCompanionToken = (userId: string, deviceId: string): string => {
  return jwt.sign({ userId, jti: deviceId, kind: "companion" }, getJwtSecret(), {
    expiresIn: 30 * 24 * 60 * 60,
  });
};
