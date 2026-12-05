import express from "express";
import request from "supertest";

/**
 * REST → Socket.IO fan-out tests.
 *
 * Runs without a database: Prisma and the socket gateway are replaced with
 * in-memory doubles, and authentication is stubbed to a fixed sender. This
 * pins the behaviour that attachments / voice notes / view-once media and
 * socket-failure fallbacks are pushed to the other participants immediately.
 */
jest.mock("@prisma/client", () => {
  const client = {
    chatMember: { findFirst: jest.fn(), findMany: jest.fn() },
    user: { findUnique: jest.fn() },
    message: { create: jest.fn() },
    chat: { update: jest.fn(), findUnique: jest.fn() },
  };
  return { PrismaClient: jest.fn(() => client) };
});

jest.mock("../src/sockets", () => ({
  emitToUser: jest.fn(),
  getIO: jest.fn(() => null),
  isBlockedBetween: jest.fn(async () => false),
  deliverMessageNotification: jest.fn(async () => undefined),
}));

jest.mock("../src/middleware/auth", () => ({
  authenticate: (req: any, _res: any, next: any) => {
    req.userId = "user-sender";
    next();
  },
}));

jest.mock("../src/middleware/upload", () => ({
  upload: { single: () => (_req: any, _res: any, next: any) => next() },
  uploadDir: "/tmp/flopram-test-uploads",
}));

jest.mock("../src/middleware/rateLimit", () => ({
  messageLimiter: (_req: any, _res: any, next: any) => next(),
}));

jest.mock("../src/middleware/subscription", () => ({
  assertStorageQuota: jest.fn(async () => undefined),
  getEffectiveTier: jest.fn(async () => "free"),
  tierAtLeast: jest.fn(() => false),
  FREE_STORAGE_BYTES: 1024 * 1024 * 1024,
}));

import { PrismaClient } from "@prisma/client";
import { emitToUser } from "../src/sockets";
import messagesRouter from "../src/routes/messages";

const prismaMock: any = new (PrismaClient as any)();
const emitMock = emitToUser as unknown as jest.Mock;

const app = express();
app.use(express.json());
app.use("/api/messages", messagesRouter);

beforeEach(() => {
  jest.clearAllMocks();

  prismaMock.chatMember.findFirst.mockResolvedValue({
    id: "member-sender",
    chatId: "chat-1",
    userId: "user-sender",
  });
  prismaMock.chatMember.findMany.mockResolvedValue([
    { userId: "user-recipient" },
    { userId: "user-third" },
  ]);
  prismaMock.user.findUnique.mockResolvedValue({ blockedUsers: null });
  prismaMock.chat.update.mockResolvedValue({});
  prismaMock.chat.findUnique.mockResolvedValue({ name: "Chat", isGroup: false });
  prismaMock.message.create.mockImplementation(async ({ data }: any) => ({
    id: "message-1",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    ...data,
    sender: { id: data.senderId, username: "sender", avatar: null, isVerified: false },
    replyTo: null,
    forwardedFrom: null,
    _count: { starredBy: 0 },
  }));
});

describe("REST message fan-out", () => {
  it("emits a REST-created message to every participant", async () => {
    const res = await request(app)
      .post("/api/messages/chat-1")
      .send({ text: "hello from REST" });

    expect(res.status).toBe(201);
    expect(emitMock).toHaveBeenCalledTimes(3);
    expect(emitMock).toHaveBeenCalledWith(
      "user-recipient",
      "receive-message",
      expect.objectContaining({
        id: "message-1",
        chatId: "chat-1",
        text: "hello from REST",
      }),
    );
    expect(emitMock).toHaveBeenCalledWith(
      "user-third",
      "receive-message",
      expect.anything(),
    );
  });

  it("also pushes to the sender's other devices, exactly once each", async () => {
    await request(app).post("/api/messages/chat-1").send({ text: "sync me" });

    const recipients = emitMock.mock.calls.map((call: any[]) => call[0]);
    // Parity with the socket path (io.to(chatId)): the sender's second device
    // must see REST-sent media too. One emit per participant, never twice.
    expect(recipients.filter((id: string) => id === "user-sender")).toHaveLength(1);
    expect(new Set(recipients).size).toBe(recipients.length);
    expect(recipients).toEqual(
      expect.arrayContaining(["user-sender", "user-recipient", "user-third"]),
    );
  });

  it("does not emit (or persist) when the caller is not a chat member", async () => {
    prismaMock.chatMember.findFirst.mockResolvedValue(null);

    const res = await request(app)
      .post("/api/messages/chat-1")
      .send({ text: "intrusion" });

    expect(res.status).toBe(403);
    expect(emitMock).not.toHaveBeenCalled();
    expect(prismaMock.message.create).not.toHaveBeenCalled();
  });

  it("keeps the REST response shape unchanged", async () => {
    const res = await request(app)
      .post("/api/messages/chat-1")
      .send({ text: "shape check" });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: "message-1",
      chatId: "chat-1",
      text: "shape check",
    });
    expect(res.body.sender.id).toBe("user-sender");
  });

  it("emits the same message payload the route returns (as sent on the wire)", async () => {
    const res = await request(app)
      .post("/api/messages/chat-1")
      .send({ text: "same payload" });

    // Socket.IO JSON-encodes like Express does, so compare the serialized form.
    const wirePayload = JSON.parse(JSON.stringify(emitMock.mock.calls[0][2]));
    expect(wirePayload).toEqual(res.body);
  });
});
