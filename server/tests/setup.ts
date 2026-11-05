import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

export { prisma };

export async function cleanupDb() {
  await prisma.pollVote.deleteMany();
  await prisma.poll.deleteMany();
  await prisma.messageHide.deleteMany();
  await prisma.starredMessage.deleteMany();
  await prisma.statusView.deleteMany();
  await prisma.status.deleteMany();
  await prisma.groupStatusPermission.deleteMany();
  await prisma.groupStatus.deleteMany();
  await prisma.channelFollower.deleteMany();
  await prisma.channelMessage.deleteMany();
  await prisma.channel.deleteMany();
  await prisma.communityMember.deleteMany();
  await prisma.communityGroup.deleteMany();
  await prisma.community.deleteMany();
  await prisma.message.deleteMany();
  await prisma.chatMember.deleteMany();
  await prisma.chat.deleteMany();
  await prisma.call.deleteMany();
  await prisma.deviceSession.deleteMany();
  await prisma.user.deleteMany();
}

export async function createUser(data: {
  username?: string;
  email?: string;
  password?: string;
  id?: string;
}) {
  const hashedPassword = await bcrypt.hash(data.password || "password123", 10);
  const { id, ...rest } = data;
  return prisma.user.create({
    data: {
      ...rest,
      username: rest.username || `user_${Date.now()}`,
      email: rest.email || `test_${Date.now()}@example.com`,
      password: hashedPassword,
    },
  });
}

export async function createChat(data: {
  name?: string;
  isGroup?: boolean;
  createdBy?: string;
  memberIds?: string[];
}) {
  const chat = await prisma.chat.create({
    data: {
      name: data.name || null,
      isGroup: data.isGroup ?? false,
      createdBy: data.createdBy || null,
    },
  });

  if (data.memberIds && data.memberIds.length > 0) {
    await prisma.chatMember.createMany({
      data: data.memberIds.map((userId, i) => ({
        chatId: chat.id,
        userId,
        role: i === 0 && data.createdBy === userId ? "admin" : "member",
      })),
    });
  }

  return chat;
}

export async function createMessage(data: {
  chatId: string;
  senderId: string;
  text?: string;
  type?: string;
}) {
  return prisma.message.create({
    data: {
      text: data.text || "Hello",
      type: data.type || "text",
      chatId: data.chatId,
      senderId: data.senderId,
    },
  });
}
