import { Router, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { authenticate, AuthRequest } from "../middleware/auth";
import { getUploadedFileUrl, upload } from "../middleware/upload";
import {
  toPublicBusiness,
  selectBusinessForChat,
  BUSINESS_PUBLIC_SELECT,
} from "../lib/business";

const router = Router();
const prisma = new PrismaClient();

const chatInclude = (userId: string) => ({
  members: {
    include: {
      user: { select: { id: true, username: true, avatar: true, online: true, lastSeen: true, isAdmin: true, isBanned: true } },
    },
  },
  messages: {
    orderBy: { createdAt: "desc" as const },
    take: 1,
    // A per-user hidden message must not surface as this user's preview.
    where: { hiddenFor: { none: { userId } } },
    include: {
      sender: { select: { id: true, username: true } },
    },
  },
  pinnedMessage: {
    include: {
      sender: { select: { id: true, username: true, avatar: true, isVerified: true } },
    },
  },
});

const fullChatInclude = {
  members: {
    include: {
      user: { select: { id: true, username: true, avatar: true, online: true, lastSeen: true, isAdmin: true, isBanned: true } },
    },
  },
  pinnedMessage: {
    include: {
      sender: { select: { id: true, username: true, avatar: true, isVerified: true } },
    },
  },
};

/**
 * Attach trusted business context to 1:1 conversations (Stage 8).
 * The association is derived server-side: for a strict 1:1 DM, the OTHER
 * participant's real BusinessProfile row — looked up by ownership, one
 * bounded query for the whole batch. Groups and non-owners get null.
 * Public fields only (see toPublicBusiness).
 */
export async function attachBusinessContext<
  T extends { id: string; isGroup: boolean; members: any[] }
>(chats: T[], myUserId: string): Promise<(T & { business: any | null })[]> {
  const otherIds = new Set<string>();
  for (const chat of chats) {
    if (chat.isGroup) continue;
    const others = chat.members
      .map((m: any) => m.userId ?? m.id)
      .filter((id: any) => typeof id === "string" && id.length > 0 && id !== myUserId);
    if (others.length === 1) otherIds.add(others[0]);
  }
  const byUser: Record<string, any> = {};
  if (otherIds.size > 0) {
    const rows = await prisma.businessProfile.findMany({
      where: { userId: { in: [...otherIds] } },
      select: BUSINESS_PUBLIC_SELECT,
    });
    for (const row of rows) byUser[row.userId] = toPublicBusiness(row);
  }
  return chats.map((chat) => ({
    ...chat,
    business: selectBusinessForChat({
      isGroup: chat.isGroup,
      memberUserIds: chat.members.map((m: any) => m.userId ?? m.id),
      myUserId,
      profilesByUserId: byUser,
    }),
  }));
}

router.get("/", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const chats = await prisma.chat.findMany({
      where: { members: { some: { userId: req.userId } } },
      include: chatInclude(req.userId!),
      orderBy: { updatedAt: "desc" },
    });

      const formatted = chats.map((chat) => ({
      id: chat.id,
      name: chat.name,
      description: chat.description,
      isGroup: chat.isGroup,
      avatar: chat.avatar,
      createdBy: chat.createdBy,
      wallpaper: chat.wallpaper,
      inviteCode: chat.inviteCode,
      pinnedMessageId: chat.pinnedMessageId,
      disappearingMessagesDuration: chat.disappearingMessagesDuration,
      onlyAdminsSend: chat.onlyAdminsSend,
      onlyAdminsEdit: chat.onlyAdminsEdit,
      mood: (chat as any).mood ?? null,
      myArchived: chat.members.find((m: any) => m.userId === req.userId)?.archived ?? false,
      members: chat.members.filter((m: any) => !m.user.isAdmin).map((m) => ({ ...m.user, role: m.role, isMuted: m.isMuted })),
      lastMessage: chat.messages[0] || null,
      pinnedMessage: chat.pinnedMessage || null,
      unreadCount: 0,
      createdAt: chat.createdAt,
    }));

    return res.json(await attachBusinessContext(formatted, req.userId!));
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/:id/archive", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { archived } = req.body;
    await prisma.chatMember.update({
      where: { userId_chatId: { userId: req.userId!, chatId: req.params.id } },
      data: { archived: !!archived },
    });
    return res.json({ success: true, archived: !!archived });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { participantId, participantIds, isGroup, name } = req.body;

    if (isGroup) {
      const ids: string[] = participantIds || (participantId ? [participantId] : []);
      const uniqueIds = [...new Set(ids.filter((id: string) => id !== req.userId))];

      const chat = await prisma.chat.create({
        data: {
          name: name || "New Group",
          isGroup: true,
          createdBy: req.userId!,
          members: {
            create: [
              { userId: req.userId!, role: "admin" },
              ...uniqueIds.map((id: string) => ({ userId: id, role: "member" })),
            ],
          },
        },
        include: fullChatInclude,
      });

      const formatted = {
        ...chat,
        members: chat.members.filter((m: any) => !m.user.isAdmin).map((m) => ({ ...m.user, role: m.role })),
      };
      return res.status(201).json(formatted);
    }

    const existing = await prisma.chat.findFirst({
      where: {
        isGroup: false,
        AND: [
          { members: { some: { userId: req.userId } } },
          { members: { some: { userId: participantId } } },
        ],
      },
      include: chatInclude(req.userId!),
    });

    if (existing) {
      const formatted = {
        ...existing,
        members: existing.members.filter((m: any) => !m.user.isAdmin).map((m) => ({ ...m.user, role: m.role })),
      };
      const [withBusiness] = await attachBusinessContext([formatted], req.userId!);
      return res.json(withBusiness);
    }

    const chat = await prisma.chat.create({
      data: {
        isGroup: false,
        members: {
          create: [{ userId: req.userId! }, { userId: participantId }],
        },
      },
      include: chatInclude(req.userId!),
    });

    const formatted = {
      ...chat,
      members: chat.members.filter((m: any) => !m.user.isAdmin).map((m) => ({ ...m.user, role: m.role })),
    };
    const [created] = await attachBusinessContext([formatted], req.userId!);
    return res.status(201).json(created);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/users", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const users = await prisma.user.findMany({
      where: { id: { not: req.userId }, isAdmin: false, isBanned: false },
      select: {
        id: true, username: true, email: true, avatar: true, online: true, lastSeen: true,
        lastSeenVisibility: true, aboutVisibility: true, customStatus: true,
      },
      orderBy: { username: "asc" },
    });
    return res.json(users.map((user) => ({
      ...user,
      lastSeen: user.lastSeenVisibility === "everyone" ? user.lastSeen : null,
      customStatus: user.aboutVisibility === "everyone" ? user.customStatus : null,
    })));
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const chat = await prisma.chat.findFirst({
      where: {
        id: req.params.id,
        members: { some: { userId: req.userId } },
      },
      include: fullChatInclude,
    });
    if (!chat) return res.status(404).json({ error: "Chat not found" });

    const formatted = {
      ...chat,
      members: chat.members.filter((m: any) => !m.user.isAdmin).map((m) => ({ ...m.user, role: m.role })),
    };
    const [withBusiness] = await attachBusinessContext([formatted], req.userId!);
    return res.json(withBusiness);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/:id/group", authenticate, upload.single("avatar"), async (req: AuthRequest, res: Response) => {
  try {
    const { name, description, wallpaper, disappearingMessagesDuration, onlyAdminsSend, onlyAdminsEdit } = req.body;
    const member = await prisma.chatMember.findFirst({
      where: { chatId: req.params.id, userId: req.userId, role: "admin" },
    });
    if (!member) return res.status(403).json({ error: "Only admins can edit the group" });

    const data: any = {};
    if (name) data.name = name;
    if (description !== undefined) data.description = description || null;
    if (wallpaper !== undefined) data.wallpaper = wallpaper || null;
    if (disappearingMessagesDuration !== undefined) data.disappearingMessagesDuration = disappearingMessagesDuration ? parseInt(disappearingMessagesDuration) : null;
    if (onlyAdminsSend !== undefined) data.onlyAdminsSend = onlyAdminsSend;
    if (onlyAdminsEdit !== undefined) data.onlyAdminsEdit = onlyAdminsEdit;
    if (req.file) data.avatar = getUploadedFileUrl(req.file);
    else if (req.body.avatar !== undefined) data.avatar = req.body.avatar;

    const chat = await prisma.chat.update({
      where: { id: req.params.id },
      data,
      include: fullChatInclude,
    });

    const formatted = {
      ...chat,
      members: chat.members.filter((m: any) => !m.user.isAdmin).map((m) => ({ ...m.user, role: m.role })),
    };
    return res.json(formatted);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/:id/members", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { userIds } = req.body;
    const chatId = req.params.id;

    const chat = await prisma.chat.findFirst({
      where: { id: chatId, isGroup: true, members: { some: { userId: req.userId } } },
    });
    if (!chat) return res.status(404).json({ error: "Group not found" });

    // 4.4.6 — adding members is admin-only. The web client already gates
    // its "+ Add" button on the caller's admin role (GroupInfoPanel.tsx:461)
    // and every other group write (role change, invite codes, settings,
    // delete) enforces admin server-side; this route was the one exception
    // — any member could add anyone. The native GroupInfoSheet also gates
    // its Add toggle on the server-provided role (see the Phase 4 log).
    const requesterMember = await prisma.chatMember.findFirst({
      where: { chatId, userId: req.userId, role: "admin" },
    });
    if (!requesterMember) return res.status(403).json({ error: "Only admins can add members" });

    const existingMembers = await prisma.chatMember.findMany({
      where: { chatId },
      select: { userId: true },
    });
    const existingIds = existingMembers.map((m) => m.userId);
    const newIds = (userIds as string[]).filter((id) => !existingIds.includes(id));

    if (newIds.length === 0) {
      return res.status(400).json({ error: "All users are already members" });
    }

    await prisma.chatMember.createMany({
      data: newIds.map((userId) => ({ chatId, userId, role: "member" })),
    });

    const updated = await prisma.chat.findFirst({
      where: { id: chatId },
      include: fullChatInclude,
    });

    const formatted = {
      ...updated,
      members: updated!.members.filter((m: any) => !m.user.isAdmin).map((m) => ({ ...m.user, role: m.role })),
    };
    return res.json(formatted);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.delete("/:id/members/:userId", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { id: chatId, userId } = req.params;

    const requesterMember = await prisma.chatMember.findFirst({
      where: { chatId, userId: req.userId },
    });
    if (!requesterMember) return res.status(403).json({ error: "Not a member" });

    const targetMember = await prisma.chatMember.findFirst({
      where: { chatId, userId },
    });
    if (!targetMember) return res.status(404).json({ error: "Member not found" });

    if (requesterMember.role !== "admin" && requesterMember.userId !== userId) {
      return res.status(403).json({ error: "Only admins can remove others" });
    }

    await prisma.chatMember.delete({
      where: { userId_chatId: { userId, chatId } },
    });

    const chat = await prisma.chat.findFirst({
      where: { id: chatId },
      include: fullChatInclude,
    });

    if (chat && chat.members.length === 0) {
      await prisma.message.deleteMany({ where: { chatId } });
      await prisma.chat.delete({ where: { id: chatId } });
      return res.json({ deleted: true });
    }

    const formatted = {
      ...chat,
      members: chat!.members.map((m) => ({ ...m.user, role: m.role })),
    };
    return res.json(formatted);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/:id/leave", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const chatId = req.params.id;

    const chat = await prisma.chat.findFirst({
      where: { id: chatId, isGroup: true, members: { some: { userId: req.userId } } },
    });
    if (!chat) return res.status(404).json({ error: "Group not found" });

    if (chat.createdBy === req.userId) {
      const otherMembers = await prisma.chatMember.findMany({
        where: { chatId, userId: { not: req.userId } },
      });
      if (otherMembers.length > 0) {
        await prisma.chatMember.update({
          where: { userId_chatId: { userId: otherMembers[0].userId, chatId } },
          data: { role: "admin" },
        });
        await prisma.chat.update({
          where: { id: chatId },
          data: { createdBy: otherMembers[0].userId },
        });
      }
    }

    await prisma.chatMember.delete({
      where: { userId_chatId: { userId: req.userId!, chatId } },
    });

    const remaining = await prisma.chatMember.findMany({ where: { chatId } });
    if (remaining.length === 0) {
      await prisma.message.deleteMany({ where: { chatId } });
      await prisma.chat.delete({ where: { id: chatId } });
      return res.json({ deleted: true });
    }

    const updated = await prisma.chat.findFirst({
      where: { id: chatId },
      include: fullChatInclude,
    });

    const formatted = {
      ...updated,
      members: updated!.members.filter((m: any) => !m.user.isAdmin).map((m) => ({ ...m.user, role: m.role })),
    };
    return res.json(formatted);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.delete("/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const chatId = req.params.id;
    const chat = await prisma.chat.findUnique({ where: { id: chatId } });
    if (!chat) return res.status(404).json({ error: "Chat not found" });

    if (!chat.isGroup) {
      const membership = await prisma.chatMember.findFirst({ where: { chatId, userId: req.userId } });
      if (!membership) return res.status(403).json({ error: "Not a member" });
      await prisma.chatMember.delete({ where: { id: membership.id } });
      const remaining = await prisma.chatMember.count({ where: { chatId } });
      if (remaining === 0) {
        await prisma.message.deleteMany({ where: { chatId } });
        await prisma.chat.delete({ where: { id: chatId } });
      }
      return res.json({ deleted: true });
    }

    const member = await prisma.chatMember.findFirst({
      where: { chatId, userId: req.userId, role: "admin" },
    });
    if (!member) return res.status(403).json({ error: "Only admins can delete the group" });

    await prisma.message.deleteMany({ where: { chatId } });
    await prisma.chatMember.deleteMany({ where: { chatId } });
    await prisma.chat.delete({ where: { id: chatId } });

    return res.json({ deleted: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/:id/settings", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { description, onlyAdminsSend, onlyAdminsEdit } = req.body;
    const member = await prisma.chatMember.findFirst({
      where: { chatId: req.params.id, userId: req.userId, role: "admin" },
    });
    if (!member) return res.status(403).json({ error: "Only admins can edit settings" });

    const data: any = {};
    if (description !== undefined) data.description = description || null;
    if (onlyAdminsSend !== undefined) data.onlyAdminsSend = onlyAdminsSend;
    if (onlyAdminsEdit !== undefined) data.onlyAdminsEdit = onlyAdminsEdit;

    const chat = await prisma.chat.update({
      where: { id: req.params.id },
      data,
      include: fullChatInclude,
    });

    const formatted = {
      ...chat,
      members: chat.members.filter((m: any) => !m.user.isAdmin).map((m) => ({ ...m.user, role: m.role })),
    };
    return res.json(formatted);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/:id/members/:userId/role", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { id: chatId, userId } = req.params;
    const { role } = req.body;

    const requesterMember = await prisma.chatMember.findFirst({
      where: { chatId, userId: req.userId, role: "admin" },
    });
    if (!requesterMember) return res.status(403).json({ error: "Only admins can change roles" });

    if (userId === req.userId) return res.status(400).json({ error: "Cannot change your own role" });

    const targetMember = await prisma.chatMember.findFirst({
      where: { chatId, userId },
    });
    if (!targetMember) return res.status(404).json({ error: "Member not found" });

    await prisma.chatMember.update({
      where: { userId_chatId: { userId, chatId } },
      data: { role: role || "member" },
    });

    const chat = await prisma.chat.findFirst({
      where: { id: chatId },
      include: fullChatInclude,
    });

    const formatted = {
      ...chat,
      members: chat!.members.map((m) => ({ ...m.user, role: m.role })),
    };
    return res.json(formatted);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/:id/invite-code", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const member = await prisma.chatMember.findFirst({
      where: { chatId: req.params.id, userId: req.userId, role: "admin" },
    });
    if (!member) return res.status(403).json({ error: "Only admins can generate invite codes" });

    const code = Math.random().toString(36).substring(2, 12);
    await prisma.chat.update({ where: { id: req.params.id }, data: { inviteCode: code } });
    return res.json({ inviteCode: code });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/join/:inviteCode", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const chat = await prisma.chat.findFirst({
      where: { inviteCode: req.params.inviteCode, isGroup: true },
      include: fullChatInclude,
    });
    if (!chat) return res.status(404).json({ error: "Invalid invite code" });

    const existing = await prisma.chatMember.findFirst({
      where: { chatId: chat.id, userId: req.userId },
    });
    if (existing) return res.json({ ...chat, members: chat.members.filter((m: any) => !m.user.isAdmin).map((m) => ({ ...m.user, role: m.role })) });

    await prisma.chatMember.create({ data: { chatId: chat.id, userId: req.userId!, role: "member" } });
    const updated = await prisma.chat.findFirst({ where: { id: chat.id }, include: fullChatInclude });
    return res.json({ ...updated!, members: updated!.members.filter((m: any) => !m.user.isAdmin).map((m) => ({ ...m.user, role: m.role })) });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.put("/:id/wallpaper", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { wallpaper } = req.body;
    const member = await prisma.chatMember.findFirst({
      where: { chatId: req.params.id, userId: req.userId },
    });
    if (!member) return res.status(403).json({ error: "Not a member" });

    await prisma.chat.update({ where: { id: req.params.id }, data: { wallpaper: wallpaper || null } });
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

// 4.4.6 — per-chat disappearing-message timer (Phase 3). The group route
// above only lets a group ADMIN set disappearingMessagesDuration, so 1:1
// chats had no way to set it at all. Any member may set it in a 1:1 chat;
// groups still require admin. Allowed values are Off (0/null) and the
// durations the native/web pickers offer, in seconds.
// Enforcement already exists server-side: cleanupDisappearingMessages in
// index.ts deletes messages older than the chat's timer (hourly + on boot).
// Note its known quirk, kept deliberately: the cutoff applies to every
// message older than the duration, including ones sent before the timer
// was switched on — WhatsApp-style "only messages sent after enabling"
// would need a per-message expiresAt column.
router.put("/:id/disappearing", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { durationSeconds } = req.body;
    const duration =
      durationSeconds === null || durationSeconds === undefined
        ? null
        : Number(durationSeconds);
    const allowed = [0, 60, 300, 900, 3600, 86400];
    if (duration !== null && (!Number.isInteger(duration) || !allowed.includes(duration))) {
      return res.status(400).json({ error: "durationSeconds must be one of 0, 60, 300, 900, 3600, 86400, or null" });
    }
    const chat = await prisma.chat.findFirst({
      where: { id: req.params.id, members: { some: { userId: req.userId } } },
      select: { id: true, isGroup: true },
    });
    if (!chat) return res.status(404).json({ error: "Chat not found" });
    if (chat.isGroup) {
      const admin = await prisma.chatMember.findFirst({
        where: { chatId: req.params.id, userId: req.userId, role: "admin" },
      });
      if (!admin) return res.status(403).json({ error: "Only group admins can change disappearing messages" });
    }
    const updated = await prisma.chat.update({
      where: { id: req.params.id },
      data: { disappearingMessagesDuration: duration === null || duration === 0 ? null : duration },
      select: { id: true, disappearingMessagesDuration: true },
    });
    return res.json({ ok: true, disappearingMessagesDuration: updated.disappearingMessagesDuration });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/broadcast", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { name, memberIds } = req.body;
    if (!name?.trim() || !Array.isArray(memberIds) || memberIds.length === 0) {
      return res.status(400).json({ error: "Name and memberIds required" });
    }

    const broadcast = await prisma.broadcastList.create({
      data: {
        name: name.trim(),
        creatorId: req.userId!,
        members: {
          create: memberIds.map((userId: string) => ({ userId })),
        },
      },
      include: {
        members: { include: { user: { select: { id: true, username: true, avatar: true, online: true, lastSeen: true } } } },
      },
    });

    return res.status(201).json(broadcast);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.get("/broadcast", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const lists = await prisma.broadcastList.findMany({
      where: {
        OR: [
          { creatorId: req.userId },
          { members: { some: { userId: req.userId } } },
        ],
      },
      include: {
        members: { include: { user: { select: { id: true, username: true, avatar: true, online: true, lastSeen: true } } } },
        messages: { orderBy: { createdAt: "desc" }, take: 1 },
      },
      orderBy: { createdAt: "desc" },
    });

    return res.json(lists);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.post("/broadcast/:id/send", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { text } = req.body;
    if (!text?.trim()) return res.status(400).json({ error: "Text required" });

    const broadcast = await prisma.broadcastList.findFirst({
      where: {
        id: req.params.id,
        OR: [
          { creatorId: req.userId },
          { members: { some: { userId: req.userId } } },
        ],
      },
      include: { members: true },
    });
    if (!broadcast) return res.status(404).json({ error: "Broadcast list not found" });

    const results: any[] = [];
    for (const member of broadcast.members) {
      let dmChat = await prisma.chat.findFirst({
        where: {
          isGroup: false,
          AND: [
            { members: { some: { userId: req.userId } } },
            { members: { some: { userId: member.userId } } },
          ],
        },
      });
      if (!dmChat) {
        dmChat = await prisma.chat.create({
          data: {
            isGroup: false,
            members: { create: [{ userId: req.userId! }, { userId: member.userId }] },
          },
        });
      }
      const msg = await prisma.message.create({
        data: { text: text.trim(), senderId: req.userId!, chatId: dmChat.id, type: "text" },
      });
      await prisma.broadcastMessage.create({
        data: { text: text.trim(), broadcastListId: broadcast.id, chatId: dmChat.id },
      });
      results.push(msg);
    }

    return res.json(results);
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

router.delete("/broadcast/:id", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const broadcast = await prisma.broadcastList.findFirst({
      where: { id: req.params.id, creatorId: req.userId },
    });
    if (!broadcast) return res.status(404).json({ error: "Not found" });

    await prisma.broadcastMessage.deleteMany({ where: { broadcastListId: broadcast.id } });
    await prisma.broadcastListMember.deleteMany({ where: { broadcastListId: broadcast.id } });
    await prisma.broadcastList.delete({ where: { id: broadcast.id } });
    return res.json({ deleted: true });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

export default router;
