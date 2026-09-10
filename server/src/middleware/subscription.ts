import { Response, NextFunction } from "express";
import { PrismaClient } from "@prisma/client";
import { AuthRequest } from "../types/express";

const prisma = new PrismaClient();

export type Tier = "free" | "premium" | "business";

export const FREE_STORAGE_BYTES = 1024 * 1024 * 1024; // 1 GB

const RANK: Record<Tier, number> = { free: 0, premium: 1, business: 2 };

function normalizeTier(raw: unknown): Tier {
  return raw === "premium" || raw === "business" ? raw : "free";
}

/**
 * Effective tier: expired paid subscriptions (endDate passed) fall back
 * to free. Business verification display should follow the same rule
 * wherever it matters (see verified badge UI).
 */
export async function getEffectiveTier(userId: string): Promise<Tier> {
  try {
    const sub = await prisma.subscription.findUnique({ where: { userId } });
    if (!sub) return "free";
    const tier = normalizeTier(sub.tier);
    if (tier !== "free" && sub.endDate && sub.endDate < new Date()) return "free";
    return tier;
  } catch {
    return "free";
  }
}

export function tierAtLeast(have: Tier, need: Tier): boolean {
  return RANK[have] >= RANK[need];
}

/** Route guard: 403 + upgrade hint when the tier is insufficient. */
export function requireTier(need: Tier) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const tier = await getEffectiveTier(req.userId!);
      (req as any).tier = tier;
      if (!tierAtLeast(tier, need)) {
        const label = need === "business" ? "Business" : "Premium";
        return res.status(403).json({
          error: `This feature requires Flopram ${label}`,
          upgrade: true,
          requiredTier: need,
          currentTier: tier,
        });
      }
      next();
    } catch {
      return res.status(500).json({ error: "Subscription check failed" });
    }
  };
}

/** Live storage usage: sum of the user's message attachment bytes. */
export async function getStorageUsed(userId: string): Promise<number> {
  try {
    const agg = await prisma.message.aggregate({
      _sum: { fileSize: true },
      where: { senderId: userId, fileUrl: { not: null } },
    });
    return agg._sum.fileSize || 0;
  } catch {
    return 0;
  }
}

/**
 * Enforce the Free 1 GB quota before accepting an upload.
 * Premium/Business are unlimited. Throws { status, body } on exceed —
 * the caller must delete the already-written file.
 */
export async function assertStorageQuota(userId: string, incomingBytes: number): Promise<void> {
  const tier = await getEffectiveTier(userId);
  if (tier !== "free") return;
  const used = await getStorageUsed(userId);
  if (used + incomingBytes > FREE_STORAGE_BYTES) {
    const fmt = (n: number) =>
      n >= 1073741824 ? `${(n / 1073741824).toFixed(2)} GB` : `${(n / 1048576).toFixed(1)} MB`;
    throw {
      status: 413,
      body: {
        error: `Storage full (${fmt(used)} of 1 GB used). Premium gets unlimited storage.`,
        upgrade: true,
        requiredTier: "premium",
        used,
        limit: FREE_STORAGE_BYTES,
      },
    };
  }
}
