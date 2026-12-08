import { Router } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate, AuthRequest } from "../middleware/auth";
import { getUploadedFileUrl, upload } from "../middleware/upload";

const router = Router();
const prisma = new PrismaClient();

const MAX_COMMUNITY_GROUPS = 50;
const MAX_GROUP_MEMBERS = 1024;

router.get("/", authenticate, async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    // 4.4.6 — server-side search (?q=). The list previously had no search
    // at all: discoverable was capped at 50 ordered by createdAt, so the
    // native client could only filter what it had already fetched. With q,
    // both lists are searched by name/description (case-insensitive) across
    // the whole table; without q the response is byte-identical to before.
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const searchWhere = q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { description: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {};
    const memberships = await prisma.communityMember.findMany({
      where: { userId },
      include: {
        community: {
          include: {
            _count: { select: { members: true, groups: true } },
            announcementChat: {
              include: {
                _count: { select: { members: true } },
              },
            },
          },
        },
      },
    });
    const joined = memberships.map((m) => m.community);
    const joinedIds = joined.map((c) => c.id);

    const discoverable = await prisma.community.findMany({
      where: { id: { notIn: joinedIds }, ...searchWhere },
      include: {
        _count: { select: { members: true, groups: true } },
        announcementChat: {
          include: {
            _count: { select: { members: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    const filteredJoined = q
      ? joined.filter(
          (c: any) =>
            c.name?.toLowerCase().includes(q.toLowerCase()) ||
            c.description?.toLowerCase().includes(q.toLowerCase())
        )
      : joined;

    res.json({ joined: filteredJoined, discoverable });
  } catch (err) {
    console.error("Failed to fetch communities:", err);
    res.status(500).json({ error: "Failed to fetch communities" });
  }
});

router.get("/:id", authenticate, async (req: AuthRequest, res) => {
  try {
    const community = await prisma.community.findUnique({
      where: { id: req.params.id },
      include: {
        creator: { select: { id: true, username: true, avatar: true } },
        announcementChat: {
          include: {
            members: { include: { user: { select: { id: true, username: true, avatar: true, phone: true } } } },
            messages: { orderBy: { createdAt: "desc" as const }, take: 1, include: { sender: { select: { id: true, username: true, avatar: true } } } },
          },
        },
        members: {
          include: { user: { select: { id: true, username: true, avatar: true, online: true } } },
        },
        groups: {
          include: {
            chat: {
              include: {
                members: { include: { user: { select: { id: true, username: true, avatar: true, phone: true } } } },
                messages: { orderBy: { createdAt: "desc" as const }, take: 1, include: { sender: { select: { id: true, username: true, avatar: true } } } },
              },
            },
          },
        },
        _count: { select: { members: true, groups: true } },
      },
    });
    if (!community) return res.status(404).json({ error: "Community not found" });

    const isMember = community.members.some((m: any) => m.userId === req.userId);
    const isAdmin = community.members.some((m: any) => m.userId === req.userId && m.role === "admin");

    let sanitizedCommunity: any = community;
    if (!isMember) {
      sanitizedCommunity = {
        ...community,
        members: community.members.map((m: any) => ({
          ...m,
          user: { id: m.user.id, username: m.user.username, avatar: m.user.avatar, online: m.user.online },
        })),
        groups: community.groups.map((g: any) => ({
          ...g,
          chat: {
            ...g.chat,
            members: g.chat.members.map((m: any) => ({
              ...m,
              user: { id: m.user.id, username: m.user.username, avatar: m.user.avatar },
            })),
          },
        })),
      };
    }

    res.json({ ...sanitizedCommunity, isMember, isAdmin });
  } catch (err) {
    console.error("Failed to fetch community:", err);
    res.status(500).json({ error: "Failed to fetch community" });
  }
});

router.post("/", authenticate, upload.single("avatar"), async (req: AuthRequest, res) => {
  try {
    const { name, description } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: "Name is required" });

    const community = await prisma.community.create({
      data: {
        name: name.trim(),
        description: description?.trim() || null,
        avatar: req.file ? getUploadedFileUrl(req.file) : null,
        creatorId: req.userId!,
        members: {
          create: { userId: req.userId!, role: "admin" },
        },
      },
      include: {
        _count: { select: { members: true, groups: true } },
      },
    });

    const announcementChat = await prisma.chat.create({
      data: {
        name: `${name.trim()} Announcements`,
        isGroup: true,
        createdBy: req.userId!,
        members: {
          create: { userId: req.userId!, role: "admin" },
        },
      },
    });

    await prisma.community.update({
      where: { id: community.id },
      data: { announcementChatId: announcementChat.id },
    });
    res.status(201).json(community);
  } catch (err) {
    console.error("Failed to create community:", err);
    res.status(500).json({ error: "Failed to create community" });
  }
});

router.put("/:id", authenticate, upload.single("avatar"), async (req: AuthRequest, res) => {
  try {
    const membership = await prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId: req.params.id, userId: req.userId! } },
    });
    if (!membership || membership.role !== "admin") {
      return res.status(403).json({ error: "Only admins can edit" });
    }

    const data: any = {};
    if (req.body.name) data.name = req.body.name.trim();
    if (req.body.description !== undefined) data.description = req.body.description?.trim() || null;
    if (req.file) data.avatar = getUploadedFileUrl(req.file);

    const community = await prisma.community.update({
      where: { id: req.params.id },
      data,
      include: { _count: { select: { members: true, groups: true } } },
    });
    res.json(community);
  } catch (err) {
    console.error("Failed to update community:", err);
    res.status(500).json({ error: "Failed to update community" });
  }
});

router.delete("/:id", authenticate, async (req: AuthRequest, res) => {
  try {
    const community = await prisma.community.findUnique({ where: { id: req.params.id } });
    if (!community) return res.status(404).json({ error: "Community not found" });
    if (community.creatorId !== req.userId) {
      return res.status(403).json({ error: "Only the creator can delete" });
    }
    if (community.announcementChatId) {
      await prisma.chat.delete({ where: { id: community.announcementChatId } }).catch(() => {});
    }
    await prisma.community.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) {
    console.error("Failed to delete community:", err);
    res.status(500).json({ error: "Failed to delete community" });
  }
});

router.post("/:id/join", authenticate, async (req: AuthRequest, res) => {
  try {
    const community = await prisma.community.findUnique({ where: { id: req.params.id } });
    if (!community) return res.status(404).json({ error: "Community not found" });

    const existing = await prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId: req.params.id, userId: req.userId! } },
    });
    if (existing) return res.status(400).json({ error: "Already a member" });

    const member = await prisma.communityMember.create({
      data: { communityId: req.params.id, userId: req.userId! },
    });

    if (community.announcementChatId) {
      await prisma.chatMember.upsert({
        where: { userId_chatId: { userId: req.userId!, chatId: community.announcementChatId } },
        create: { chatId: community.announcementChatId, userId: req.userId! },
        update: {},
      }).catch(() => {});
    }

    res.status(201).json(member);
  } catch (err) {
    console.error("Failed to join community:", err);
    res.status(500).json({ error: "Failed to join community" });
  }
});

router.post("/:id/leave", authenticate, async (req: AuthRequest, res) => {
  try {
    const community = await prisma.community.findUnique({ where: { id: req.params.id } });
    if (!community) return res.status(404).json({ error: "Community not found" });
    if (community.creatorId === req.userId) {
      return res.status(400).json({ error: "Creator cannot leave. Transfer ownership or delete." });
    }
    await prisma.communityMember.delete({
      where: { communityId_userId: { communityId: req.params.id, userId: req.userId! } },
    });
    if (community.announcementChatId) {
      await prisma.chatMember.delete({
        where: { userId_chatId: { userId: req.userId!, chatId: community.announcementChatId } },
      }).catch(() => {});
    }
    res.json({ ok: true });
  } catch (err) {
    console.error("Failed to leave community:", err);
    res.status(500).json({ error: "Failed to leave community" });
  }
});

router.post("/:id/members", authenticate, async (req: AuthRequest, res) => {
  try {
    const membership = await prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId: req.params.id, userId: req.userId! } },
    });
    if (!membership || membership.role !== "admin") {
      return res.status(403).json({ error: "Only admins can add members" });
    }

    const { userIds } = req.body;
    if (!Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({ error: "userIds array required" });
    }

    const data = userIds.map((uid: string) => ({
      communityId: req.params.id,
      userId: uid,
    }));

    await prisma.communityMember.createMany({ data, skipDuplicates: true });
    res.json({ ok: true });
  } catch (err) {
    console.error("Failed to add members:", err);
    res.status(500).json({ error: "Failed to add members" });
  }
});

router.delete("/:id/members/:userId", authenticate, async (req: AuthRequest, res) => {
  try {
    const membership = await prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId: req.params.id, userId: req.userId! } },
    });
    if (!membership || membership.role !== "admin") {
      return res.status(403).json({ error: "Only admins can remove members" });
    }
    await prisma.communityMember.delete({
      where: { communityId_userId: { communityId: req.params.id, userId: req.params.userId } },
    });
    res.json({ ok: true });
  } catch (err) {
    console.error("Failed to remove member:", err);
    res.status(500).json({ error: "Failed to remove member" });
  }
});

router.post("/:id/groups", authenticate, async (req: AuthRequest, res) => {
  try {
    const membership = await prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId: req.params.id, userId: req.userId! } },
    });
    if (!membership || membership.role !== "admin") {
      return res.status(403).json({ error: "Only admins can add groups" });
    }

    const groupCount = await prisma.communityGroup.count({
      where: { communityId: req.params.id },
    });
    if (groupCount >= MAX_COMMUNITY_GROUPS) {
      return res.status(400).json({ error: `Community can have at most ${MAX_COMMUNITY_GROUPS} groups` });
    }

    const { chatId } = req.body;
    if (!chatId) return res.status(400).json({ error: "chatId required" });

    const chat = await prisma.chat.findUnique({
      where: { id: chatId },
      include: { _count: { select: { members: true } } },
    });
    if (!chat) return res.status(404).json({ error: "Chat not found" });

    const existingLink = await prisma.communityGroup.findUnique({
      where: { communityId_chatId: { communityId: req.params.id, chatId } },
    });
    if (existingLink) return res.status(400).json({ error: "Group already linked" });

    const link = await prisma.communityGroup.create({
      data: { communityId: req.params.id, chatId },
      include: {
        chat: {
          include: {
            members: { include: { user: { select: { id: true, username: true, avatar: true, phone: true } } } },
          },
        },
      },
    });
    res.status(201).json(link);
  } catch (err) {
    console.error("Failed to add group:", err);
    res.status(500).json({ error: "Failed to add group" });
  }
});

router.delete("/:id/groups/:chatId", authenticate, async (req: AuthRequest, res) => {
  try {
    const membership = await prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId: req.params.id, userId: req.userId! } },
    });
    if (!membership || membership.role !== "admin") {
      return res.status(403).json({ error: "Only admins can remove groups" });
    }
    await prisma.communityGroup.delete({
      where: { communityId_chatId: { communityId: req.params.id, chatId: req.params.chatId } },
    });
    res.json({ ok: true });
  } catch (err) {
    console.error("Failed to remove group:", err);
    res.status(500).json({ error: "Failed to remove group" });
  }
});

router.post("/:id/announcement/:memberId/grant", authenticate, async (req: AuthRequest, res) => {
  try {
    const membership = await prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId: req.params.id, userId: req.userId! } },
    });
    if (!membership || membership.role !== "admin") {
      return res.status(403).json({ error: "Only admins can grant posting rights" });
    }

    const community = await prisma.community.findUnique({ where: { id: req.params.id } });
    if (!community?.announcementChatId) {
      return res.status(400).json({ error: "No announcement group" });
    }

    await prisma.chatMember.upsert({
      where: { userId_chatId: { userId: req.params.memberId, chatId: community.announcementChatId } },
      create: { chatId: community.announcementChatId, userId: req.params.memberId, role: "admin" },
      update: { role: "admin" },
    });

    res.json({ ok: true });
  } catch (err) {
    console.error("Failed to grant announcement rights:", err);
    res.status(500).json({ error: "Failed to grant announcement rights" });
  }
});

router.post("/:id/announcement/:memberId/revoke", authenticate, async (req: AuthRequest, res) => {
  try {
    const membership = await prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId: req.params.id, userId: req.userId! } },
    });
    if (!membership || membership.role !== "admin") {
      return res.status(403).json({ error: "Only admins can revoke posting rights" });
    }

    const community = await prisma.community.findUnique({ where: { id: req.params.id } });
    if (!community?.announcementChatId) {
      return res.status(400).json({ error: "No announcement group" });
    }

    const targetMember = await prisma.chatMember.findUnique({
      where: { userId_chatId: { userId: req.params.memberId, chatId: community.announcementChatId } },
    });
    if (targetMember && targetMember.role === "admin") {
      await prisma.chatMember.update({
        where: { id: targetMember.id },
        data: { role: "member" },
      });
    }

    res.json({ ok: true });
  } catch (err) {
    console.error("Failed to revoke announcement rights:", err);
    res.status(500).json({ error: "Failed to revoke announcement rights" });
  }
});

export default router;
