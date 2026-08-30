import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const password = await bcrypt.hash("password123", 12);

  const alice = await prisma.user.upsert({
    where: { email: "alice@test.com" },
    update: {},
    create: { username: "alice", email: "alice@test.com", password },
  });

  const bob = await prisma.user.upsert({
    where: { email: "bob@test.com" },
    update: {},
    create: { username: "bob", email: "bob@test.com", password },
  });

  const carol = await prisma.user.upsert({
    where: { email: "carol@test.com" },
    update: {},
    create: { username: "carol", email: "carol@test.com", password },
  });

  const chat = await prisma.chat.create({
    data: {
      isGroup: false,
      members: {
        create: [{ userId: alice.id }, { userId: bob.id }],
      },
    },
  });

  await prisma.message.createMany({
    data: [
      { text: "Hey Bob! 👋", senderId: alice.id, chatId: chat.id },
      { text: "Hey Alice! How are you?", senderId: bob.id, chatId: chat.id },
      { text: "I'm great, thanks! Ready to test the app?", senderId: alice.id, chatId: chat.id },
    ],
  });

  console.log("Seed data created successfully");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
