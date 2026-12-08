import { Router, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate } from "../middleware/auth";
import { AuthRequest } from "../types/express";
import { getUploadedFileUrl, upload } from "../middleware/upload";

const router = Router();
const prisma = new PrismaClient();

// ---------------------------------------------------------------------------
// 4.4.6 — Phase 4 additions (mute + per-status audience). Everything
// else in this file is the master copy (97a51ec9, SHA d4fa8eb9…),
// unchanged. Base verified by fetching master fresh before editing.
// ---------------------------------------------------------------------------

const AUDIENCES = new Set(["everyone", "only", "except"]);

/**
 * audienceUserIds arrives either as a JSON array (JSON body) or as a
 * JSON string (multipart form from the native composer). Returns null
 * when the shape is wrong. Single return type { …, error } — the
 * server tsconfig runs with strict:false, where discriminated-union
 * narrowing does not apply (same trap as validateScheduleAt).
 */
function parseAudienceIds(raw: unknown): string[] | null {
  if (raw == null) return [];
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(parsed)) return null;
  const ids = parsed.filter(
    (value): value is string =>
      typeof value === "string" && value.length > 0 && value.length <= 64
  );
  if (ids.length !== parsed.length) return null;
  return [...new Set(ids)];
}

async function validateAudience(
  audience: unknown,
  rawIds: unknown
): Promise<{ audience: string; userIds: string[]; error: string | null }> {
  const value =
    typeof audience === "string" && AUDIENCES.has(audience) ? audience : "everyone";
  const ids = parseAudienceIds(rawIds);
  if (ids === null) return { audience: "everyone", userIds: [], error: "audienceUserIds must be a JSON array of user ids" };
  if (value === "everyone") return { audience: value, userIds: [], error: null };
  if (ids.length === 0) return { audience: value, userIds: [], error: "Pick at least one person for this audience" };
  if (ids.length > 100) return { audience: value, userIds: [], error: "Audience list is limited to 100 people" };
  const found = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: { id: true },
  });
  if (found.length !== ids.length) return { audience: value, userIds: [], error: "Unknown user in audience list" };
  return { audience: value, userIds: ids, error: null };
}

/**
 * Per-status audience enforcement for the list route. The author
 * always sees their own statuses. "only" = author + listed users;
 * "except" = everyone but the listed users. There is no server-side
 * contacts graph, so no "contacts" audience exists — and the
 * account-level statusVisibility is NOT enforced here either
 * (pre-existing master behaviour; changing it would hide statuses
 * users currently see).
 */
function statusVisibleTo(status: any, viewerId: string | undefined): boolean {
  if (!viewerId) return true;
  if (status.userId === viewerId) return true;
  const audience = typeof status.audience === "string" ? status.audience : "everyone";
  if (audience === "everyone") return true;
  let ids: string[] = [];
  try {
    const parsed = JSON.parse(status.audienceUserIds || "[]");
    if (Array.isArray(parsed)) {
      ids = parsed.filter((value: unknown): value is string => typeof value === "string");
    }
  } catch {
    ids = [];
  }
  if (audience === "only") return ids.includes(viewerId);
  if (audience === "except") return !ids.includes(viewerId);
  return true;
}

router.get("/", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const now = new Date();
    const statuses = await prisma.status.findMany({
      where: {
        expiresAt: { gt: now },
      },
      include: {
        user: { select: { id: true, username: true, avatar: true, isVerified: true } },
        _count: { select: { views: true, likes: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    // 4.4.6 — audience filtering happens before grouping, and each
    // group carries `muted` so the client can move muted authors out
    // of Recent updates without a second fetch.
    const visible = statuses.filter((s: any) => statusVisibleTo(s, req.userId));
    const mutedRows = req.userId
      ? await prisma.statusMute.findMany({
          where: { userId: req.userId },
          select: { mutedUserId: true },
        })
      : [];
    const mutedSet = new Set(mutedRows.map((row) => row.mutedUserId));

    const grouped: Record<string, any[]> = {};
    for (const s of visible) {
      if (!grouped[s.userId]) grouped[s.userId] = [];
      grouped[s.userId].push({
        ...s,
        viewed: false,
      });
    }

    if (req.userId) {
      const viewIds = await prisma.statusView.findMany({
        where: { userId: req.userId },
        select: { statusId: true },
      });
      const viewedSet = new Set(viewIds.map((v) => v.statusId));
      const likeIds = await prisma.statusLike.findMany({
        where: { userId: req.userId },
        select: { statusId: true },
      });
      const likedSet = new Set(likeIds.map((l) => l.statusId));

      for (const userId of Object.keys(grouped)) {
        grouped[userId] = grouped[userId].map((s) => ({
          ...s,
          viewed: viewedSet.has(s.id),
          liked: likedSet.has(s.id),
        }));
      }
    }

    const result = Object.entries(grouped).map(([userId, items]) => ({
      userId,
      user: items[0].user,
      statuses: items,
      allViewed: items.every((s: any) => s.viewed),
      muted: mutedSet.has(userId),
    }));

    result.sort((a, b) => {
      if (a.allViewed !== b.allViewed) return a.allViewed ? 1 : -1;
      const latestA = new Date(a.statuses[0].createdAt).getTime();
      const latestB = new Date(b.statuses[0].createdAt).getTime();
      return latestB - latestA;
    });

    return res.json(result);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

// 4.4.6 — muted authors, newest first. The client uses this for the
// muted section / unmute affordance when a muted author has no active
// statuses (and so appears in no group from GET /).
router.get("/muted", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const mutes = await prisma.statusMute.findMany({
      where: { userId: req.userId },
      include: {
        muted: { select: { id: true, username: true, avatar: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return res.json(
      mutes.map((mute: any) => ({ ...mute.muted, mutedAt: mute.createdAt }))
    );
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

// 4.4.6 — mute a contact's status updates. Muting never deletes
// anything and never notifies the muted contact; it only changes
// what the muter's list shows (muted flag in GET /).
router.post("/mute/:userId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const targetId = req.params.userId;
    if (targetId === req.userId) {
      return res.status(400).json({ error: "You cannot mute your own updates" });
    }
    const target = await prisma.user.findUnique({
      where: { id: targetId },
      select: { id: true },
    });
    if (!target) return res.status(404).json({ error: "User not found" });
    const mute = await prisma.statusMute.upsert({
      where: { userId_mutedUserId: { userId: req.userId!, mutedUserId: targetId } },
      update: {},
      create: { userId: req.userId!, mutedUserId: targetId },
    });
    return res.status(201).json({ ok: true, muted: true, mutedAt: mute.createdAt });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.delete("/mute/:userId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    await prisma.statusMute.deleteMany({
      where: { userId: req.userId, mutedUserId: req.params.userId },
    });
    return res.json({ ok: true, muted: false });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post(
  "/",
  authenticate,
  upload.single("media"),
  async (req: AuthRequest, res: Response) => {
    try {
      const { text, backgroundColor, audience, audienceUserIds } = req.body;
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

      // 4.4.6 — per-status audience, validated before anything is stored.
      const parsedAudience = await validateAudience(audience, audienceUserIds);
      if (parsedAudience.error) {
        return res.status(400).json({ error: parsedAudience.error });
      }

      const data: any = {
        text: text || null,
        backgroundColor: backgroundColor || "#16a34a",
        userId: req.userId!,
        expiresAt,
        audience: parsedAudience.audience,
        audienceUserIds: JSON.stringify(parsedAudience.userIds),
      };

      if (req.file) {
        data.mediaUrl = getUploadedFileUrl(req.file);
        const mimeType = (req.file.mimetype || "").split(";")[0].toLowerCase();
        const extension = req.file.originalname.split(".").pop()?.toLowerCase() || "";
        const videoExtensions = new Set(["mp4", "m4v", "mov", "webm", "3gp", "3gpp", "3g2", "mkv", "avi", "mpeg", "mpg"]);
        const imageExtensions = new Set(["jpg", "jpeg", "png", "webp", "gif", "heic", "heif"]);
        data.mediaType = mimeType.startsWith("image/") || imageExtensions.has(extension) ? "image" : mimeType.startsWith("video/") || videoExtensions.has(extension) ? "video" : null;
        if (!data.mediaType) return res.status(415).json({ error: "Unsupported status media type" });
      }

      const status = await prisma.status.create({
        data,
        include: {
          user: { select: { id: true, username: true, avatar: true, isVerified: true } },
          _count: { select: { views: true } },
        },
      });

      return res.status(201).json(status);
    } catch {
      return res.status(500).json({ error: "Server error" });
    }
  }
);

// 4.4.6 — change a posted status's audience (owner only). Same
// validation as POST /; the list route enforces the new value on the
// next fetch.
router.put("/:id/audience", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const status = await prisma.status.findUnique({ where: { id: req.params.id } });
    if (!status) return res.status(404).json({ error: "Status not found" });
    if (status.userId !== req.userId) return res.status(403).json({ error: "Forbidden" });
    const parsedAudience = await validateAudience(req.body?.audience, req.body?.audienceUserIds);
    if (parsedAudience.error) {
      return res.status(400).json({ error: parsedAudience.error });
    }
    const updated = await prisma.status.update({
      where: { id: req.params.id },
      data: {
        audience: parsedAudience.audience,
        audienceUserIds: JSON.stringify(parsedAudience.userIds),
      },
      include: {
        user: { select: { id: true, username: true, avatar: true, isVerified: true } },
        _count: { select: { views: true, likes: true } },
      },
    });
    return res.json(updated);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/:id/view", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const existing = await prisma.statusView.findUnique({
      where: {
        statusId_userId: { statusId: req.params.id, userId: req.userId! },
      },
    });

    if (!existing) {
      await prisma.statusView.create({
        data: { statusId: req.params.id, userId: req.userId! },
      });
    }

    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/:id/views", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const status = await prisma.status.findUnique({ where: { id: req.params.id } });
    if (!status) return res.status(404).json({ error: "Status not found" });
    if (status.userId !== req.userId) return res.status(403).json({ error: "Forbidden" });

    const views = await prisma.statusView.findMany({
      where: { statusId: req.params.id },
      include: {
        user: { select: { id: true, username: true, avatar: true, isVerified: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    return res.json(views);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/:id/likes", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const status = await prisma.status.findUnique({ where: { id: req.params.id } });
    if (!status) return res.status(404).json({ error: "Status not found" });
    if (status.userId !== req.userId) return res.status(403).json({ error: "Forbidden" });

    const likes = await prisma.statusLike.findMany({
      where: { statusId: req.params.id },
      include: { user: { select: { id: true, username: true, avatar: true } } },
      orderBy: { createdAt: "asc" },
    });
    return res.json(likes);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/:id/like", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const status = await prisma.status.findUnique({ where: { id: req.params.id } });
    if (!status) return res.status(404).json({ error: "Status not found" });
    if (status.userId === req.userId) return res.status(400).json({ error: "You cannot like your own status" });

    const existing = await prisma.statusLike.findUnique({
      where: {
        statusId_userId: { statusId: req.params.id, userId: req.userId! },
      },
    });

    let liked: boolean;
    if (existing) {
      await prisma.statusLike.delete({ where: { id: existing.id } });
      liked = false;
    } else {
      await prisma.statusLike.create({
        data: { statusId: req.params.id, userId: req.userId! },
      });
      liked = true;
    }

    const count = await prisma.statusLike.count({ where: { statusId: req.params.id } });
    return res.json({ liked, count });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.delete("/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const status = await prisma.status.findFirst({
      where: { id: req.params.id, userId: req.userId },
    });
    if (!status) return res.status(404).json({ error: "Not found" });

    await prisma.status.delete({ where: { id: req.params.id } });
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

export default router;
