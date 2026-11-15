import express from "express";
import request from "supertest";

const mockPrivateEmit = jest.fn();
const mockRoomEmit = jest.fn();
const mockRoomTo = jest.fn(() => ({ emit: mockRoomEmit }));

jest.mock("@prisma/client", () => {
  const client = {
    message: { findUnique: jest.fn(), findMany: jest.fn(), update: jest.fn() },
    messageHide: { upsert: jest.fn() },
    chatMember: { findFirst: jest.fn() },
    starredMessage: { findMany: jest.fn() },
    chat: { findMany: jest.fn(), findUnique: jest.fn() },
    businessProfile: { findMany: jest.fn() },
  };
  return { PrismaClient: jest.fn(() => client) };
});

jest.mock("../src/middleware/auth", () => ({
  authenticate: (req: any, _res: any, next: any) => {
    req.userId = "user-1";
    next();
  },
}));

jest.mock("../src/sockets", () => ({
  emitToUser: mockPrivateEmit,
  getIO: () => ({ to: mockRoomTo }),
}));

import { PrismaClient } from "@prisma/client";
import messagesRouter from "../src/routes/messages";
import chatsRouter from "../src/routes/chats";

const prismaMock: any = new (PrismaClient as any)();
const app = express();
app.use(express.json());
app.use("/api/messages", messagesRouter);
app.use("/api/chats", chatsRouter);

const message = {
  id: "message-1",
  chatId: "chat-1",
  senderId: "user-1",
  text: "hello",
  type: "text",
  deletedForEveryone: false,
};

beforeEach(() => {
  jest.clearAllMocks();
  prismaMock.message.findUnique.mockResolvedValue(message);
  prismaMock.message.findMany.mockResolvedValue([]);
  prismaMock.message.update.mockResolvedValue({ ...message, deletedForEveryone: true });
  prismaMock.messageHide.upsert.mockResolvedValue({});
  prismaMock.chatMember.findFirst.mockResolvedValue({ id: "member-1" });
  prismaMock.starredMessage.findMany.mockResolvedValue([]);
  prismaMock.chat.findMany.mockResolvedValue([]);
  prismaMock.chat.findUnique.mockResolvedValue({ name: "Chat", isGroup: false });
  prismaMock.businessProfile.findMany.mockResolvedValue([]);
});

describe("REST message deletion", () => {
  it("stores Delete for Me for the authenticated member without mutating or broadcasting globally", async () => {
    const res = await request(app).delete("/api/messages/message-1?mode=me");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, hiddenForMe: true, id: "message-1" });
    expect(prismaMock.chatMember.findFirst).toHaveBeenCalledWith({
      where: { chatId: "chat-1", userId: "user-1" },
    });
    expect(prismaMock.messageHide.upsert).toHaveBeenCalledWith({
      where: { userId_messageId: { userId: "user-1", messageId: "message-1" } },
      update: {},
      create: { userId: "user-1", messageId: "message-1" },
    });
    expect(prismaMock.message.update).not.toHaveBeenCalled();
    expect(mockPrivateEmit).toHaveBeenCalledWith(
      "user-1",
      "message-deleted",
      expect.objectContaining({ chatId: "chat-1", messageId: "message-1", hiddenForMe: true }),
    );
    expect(mockRoomTo).not.toHaveBeenCalled();
  });

  it("rejects Delete for Me for a non-member without recording a hide", async () => {
    prismaMock.chatMember.findFirst.mockResolvedValue(null);

    const res = await request(app).delete("/api/messages/message-1?mode=me");

    expect(res.status).toBe(403);
    expect(prismaMock.messageHide.upsert).not.toHaveBeenCalled();
    expect(mockPrivateEmit).not.toHaveBeenCalled();
  });

  it("repeated Delete for Me requests stay idempotent (upsert, never global)", async () => {
    const first = await request(app).delete("/api/messages/message-1?mode=me");
    const second = await request(app).delete("/api/messages/message-1?mode=me");

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    // The composite unique (userId, messageId) makes the DB upsert a no-op
    // on the repeat; the route never falls back to a global mutation.
    expect(prismaMock.messageHide.upsert).toHaveBeenCalledTimes(2);
    expect(prismaMock.message.update).not.toHaveBeenCalled();
    expect(mockRoomTo).not.toHaveBeenCalled();
    expect(mockPrivateEmit).toHaveBeenCalledTimes(2);
  });

  it("restricts Delete for Everyone to the sender and broadcasts the global deletion", async () => {
    prismaMock.message.findUnique.mockResolvedValue({ ...message, senderId: "another-user" });
    const denied = await request(app).delete("/api/messages/message-1?mode=everyone");

    expect(denied.status).toBe(403);
    expect(prismaMock.message.update).not.toHaveBeenCalled();
    expect(mockRoomTo).not.toHaveBeenCalled();

    prismaMock.message.findUnique.mockResolvedValue(message);
    const allowed = await request(app).delete("/api/messages/message-1?mode=everyone");

    expect(allowed.status).toBe(200);
    expect(prismaMock.message.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "message-1" },
        data: expect.objectContaining({ deletedForEveryone: true }),
      }),
    );
    expect(mockRoomTo).toHaveBeenCalledWith("chat-1");
    expect(mockRoomEmit).toHaveBeenCalledWith(
      "message-deleted",
      expect.objectContaining({ chatId: "chat-1", messageId: "message-1" }),
    );
    expect(prismaMock.messageHide.upsert).not.toHaveBeenCalled();
  });
});

describe("REST per-user message visibility filters", () => {
  it("scopes history, search, media, export, starred messages, and chat previews to the requester", async () => {
    await request(app).get("/api/messages/chat-1");
    const historyWhere = prismaMock.message.findMany.mock.calls.at(-1)[0].where;
    expect(historyWhere.AND).toContainEqual({ hiddenFor: { none: { userId: "user-1" } } });

    await request(app).get("/api/messages/search?q=hello");
    const searchWhere = prismaMock.message.findMany.mock.calls.at(-1)[0].where;
    expect(searchWhere.AND).toContainEqual({ hiddenFor: { none: { userId: "user-1" } } });

    await request(app).get("/api/messages/media/chat-1");
    expect(prismaMock.message.findMany.mock.calls.at(-1)[0].where).toMatchObject({
      hiddenFor: { none: { userId: "user-1" } },
    });

    await request(app).get("/api/messages/export/chat-1");
    expect(prismaMock.message.findMany.mock.calls.at(-1)[0].where).toMatchObject({
      hiddenFor: { none: { userId: "user-1" } },
    });

    await request(app).get("/api/messages/starred/user-1");
    expect(prismaMock.starredMessage.findMany.mock.calls.at(-1)[0].where.message).toMatchObject({
      hiddenFor: { none: { userId: "user-1" } },
    });

    await request(app).get("/api/chats");
    expect(prismaMock.chat.findMany.mock.calls.at(-1)[0].include.messages.where).toEqual({
      hiddenFor: { none: { userId: "user-1" } },
    });
  });
});
