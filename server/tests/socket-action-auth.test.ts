import express from "express";
import request from "supertest";

/**
 * Socket action authorization tests (delete-message / pin-message).
 *
 * Runs without a database: Prisma and the Socket.IO server are replaced with
 * in-memory doubles. setupSocket's connection callback is invoked directly
 * with a fake socket, so the real handler logic runs against the doubles:
 *
 *  - delete-message must validate mode/chat/message, keep a cross-chat
 *    messageId from mutating, restrict "everyone" to the sender and per-user
 *    ("me") deletion to chat members, all using the JWT-backed identity.
 *  - pin-message must mirror REST: admin-only, message must belong to the
 *    chat, otherwise reject WITHOUT mutating or broadcasting success.
 */

jest.mock("@prisma/client", () => {
  const client = {
    chatMember: { findFirst: jest.fn(), findMany: jest.fn() },
    user: { findUnique: jest.fn(), update: jest.fn() },
    message: { findUnique: jest.fn(), update: jest.fn() },
    messageHide: { upsert: jest.fn() },
    chat: { update: jest.fn() },
    deviceSession: { findUnique: jest.fn(), upsert: jest.fn() },
  };
  return { PrismaClient: jest.fn(() => client) };
});

jest.mock("../src/middleware/auth", () => ({
  authenticate: (req: any, _res: any, next: any) => {
    req.userId = "user-sender";
    next();
  },
}));

// Capture the io instance setupSocket builds so the connection callback and
// room broadcast channel can be driven directly.
jest.mock("socket.io", () => {
  const roomEmit = jest.fn();
  const to = jest.fn(() => ({ emit: roomEmit }));
  const fakeIo = {
    use: jest.fn(),
    on: jest.fn(),
    to,
    __roomEmit: roomEmit,
    __to: to,
  };
  return { Server: jest.fn(() => fakeIo), __fakeIo: fakeIo };
});

import { PrismaClient } from "@prisma/client";
import { setupSocket } from "../src/sockets";

const prismaMock: any = new (PrismaClient as any)();
const sockMod: any = require("socket.io");
const fakeIo = sockMod.__fakeIo;

let connectionCb: (socket: any) => Promise<void> | void;

type FakeSocket = {
  id: string;
  emit: jest.Mock;
  join: jest.Mock;
  handlers: Record<string, (payload: any, ack?: (res: any) => void) => void>;
};

function makeSocket(): FakeSocket {
  const socket: any = {
    id: "socket-test",
    // JWT-backed identity exactly as the real middleware sets it.
    userId: "user-sender",
    emit: jest.fn(),
    join: jest.fn(),
    broadcast: { emit: jest.fn() },
    handlers: {} as Record<string, any>,
  };
  socket.on = jest.fn((ev: string, cb: any) => {
    socket.handlers[ev] = cb;
  });
  return socket as FakeSocket;
}

/** Boots the gateway with an admin-free connection and returns the socket. */
async function bootSocket(): Promise<FakeSocket> {
  const socket = makeSocket();
  await connectionCb(socket);
  return socket;
}

const baseMessage = (overrides: Record<string, unknown> = {}) => ({
  id: "message-1",
  chatId: "chat-1",
  senderId: "user-sender",
  text: "hello",
  type: "text",
  deletedForEveryone: false,
  ...overrides,
});

beforeEach(() => {
  jest.clearAllMocks();
  fakeIo.__roomEmit.mockClear();
  fakeIo.__to.mockClear();
  fakeIo.on.mockImplementation((_ev: string, cb: any) => {
    if (_ev === "connection") connectionCb = cb;
  });
  setupSocket({} as any);

  prismaMock.user.findUnique.mockResolvedValue({ isAdmin: false });
  prismaMock.user.update.mockResolvedValue({});
  prismaMock.deviceSession.upsert.mockResolvedValue({});
  prismaMock.deviceSession.findUnique.mockResolvedValue(null);
  prismaMock.chatMember.findMany.mockResolvedValue([]);
  prismaMock.chatMember.findFirst.mockResolvedValue({
    id: "member-1",
    chatId: "chat-1",
    userId: "user-other",
    role: "member",
  });
  prismaMock.message.findUnique.mockResolvedValue(baseMessage());
  prismaMock.message.update.mockResolvedValue(baseMessage({ deletedForEveryone: true }));
  prismaMock.messageHide.upsert.mockResolvedValue({});
  prismaMock.chat.update.mockResolvedValue({});
});

describe("socket delete-message authorization", () => {
  it("rejects an invalid payload (missing mode) without mutating", async () => {
    const socket = await bootSocket();
    await socket.handlers["delete-message"]({ chatId: "chat-1", messageId: "message-1" });

    expect(prismaMock.message.update).not.toHaveBeenCalled();
    expect(fakeIo.__roomEmit).not.toHaveBeenCalled();
    expect(socket.emit).toHaveBeenCalledWith(
      "message-error",
      expect.objectContaining({ error: "Invalid delete request", chatId: "chat-1" }),
    );
  });

  it("rejects a message that does not exist without mutating", async () => {
    prismaMock.message.findUnique.mockResolvedValue(null);
    const socket = await bootSocket();
    await socket.handlers["delete-message"]({
      chatId: "chat-1",
      messageId: "missing",
      mode: "everyone",
    });

    expect(prismaMock.message.update).not.toHaveBeenCalled();
    expect(fakeIo.__roomEmit).not.toHaveBeenCalled();
    expect(socket.emit).toHaveBeenCalledWith(
      "message-error",
      expect.objectContaining({ error: "Message not found", chatId: "chat-1" }),
    );
  });

  it("refuses a messageId belonging to another chat (chat/message mismatch)", async () => {
    prismaMock.message.findUnique.mockResolvedValue(baseMessage({ chatId: "chat-other" }));
    const socket = await bootSocket();
    await socket.handlers["delete-message"]({
      chatId: "chat-1",
      messageId: "message-1",
      mode: "me",
    });

    expect(prismaMock.message.update).not.toHaveBeenCalled();
    expect(fakeIo.__roomEmit).not.toHaveBeenCalled();
    expect(socket.emit).toHaveBeenCalledWith(
      "message-error",
      expect.objectContaining({ error: "Message not found", chatId: "chat-1" }),
    );
  });

  it("mode=everyone by a non-sender is rejected without mutation or broadcast", async () => {
    prismaMock.message.findUnique.mockResolvedValue(baseMessage({ senderId: "user-real-sender" }));
    const socket = await bootSocket();
    await socket.handlers["delete-message"]({
      chatId: "chat-1",
      messageId: "message-1",
      mode: "everyone",
    });

    expect(prismaMock.message.update).not.toHaveBeenCalled();
    expect(fakeIo.__roomEmit).not.toHaveBeenCalled();
    expect(socket.emit).toHaveBeenCalledWith(
      "message-error",
      expect.objectContaining({ error: expect.stringContaining("Only the sender") }),
    );
  });

  it("mode=everyone by the sender deletes and broadcasts message-deleted", async () => {
    const socket = await bootSocket();
    await socket.handlers["delete-message"]({
      chatId: "chat-1",
      messageId: "message-1",
      mode: "everyone",
    });

    expect(prismaMock.message.update).toHaveBeenCalledWith({
      where: { id: "message-1" },
      data: expect.objectContaining({ deletedForEveryone: true, type: "text" }),
      include: expect.anything(),
    });
    expect(fakeIo.__to).toHaveBeenCalledWith("chat-1");
    expect(fakeIo.__roomEmit).toHaveBeenCalledWith(
      "message-deleted",
      expect.objectContaining({ chatId: "chat-1", messageId: "message-1" }),
    );
    expect(prismaMock.messageHide.upsert).not.toHaveBeenCalled();
    expect(socket.emit).not.toHaveBeenCalled();
  });

  it("mode=me by a non-member is rejected without mutation", async () => {
    prismaMock.chatMember.findFirst.mockResolvedValue(null);
    const socket = await bootSocket();
    await socket.handlers["delete-message"]({
      chatId: "chat-1",
      messageId: "message-1",
      mode: "me",
    });

    expect(prismaMock.message.update).not.toHaveBeenCalled();
    expect(prismaMock.messageHide.upsert).not.toHaveBeenCalled();
    expect(fakeIo.__roomEmit).not.toHaveBeenCalled();
    expect(socket.emit).toHaveBeenCalledWith(
      "message-error",
      expect.objectContaining({ error: expect.stringContaining("not a member") }),
    );
  });

  it("mode=me by a member persists a private per-user hide without global mutation", async () => {
    const socket = await bootSocket();
    await socket.handlers["delete-message"]({
      chatId: "chat-1",
      messageId: "message-1",
      mode: "me",
    });

    expect(prismaMock.messageHide.upsert).toHaveBeenCalledWith({
      where: { userId_messageId: { userId: "user-sender", messageId: "message-1" } },
      update: {},
      create: { userId: "user-sender", messageId: "message-1" },
    });
    expect(prismaMock.message.update).not.toHaveBeenCalled();
    expect(fakeIo.__to).toHaveBeenCalledWith("socket-test");
    expect(fakeIo.__to).not.toHaveBeenCalledWith("chat-1");
    expect(fakeIo.__roomEmit).toHaveBeenCalledWith(
      "message-deleted",
      expect.objectContaining({
        chatId: "chat-1",
        messageId: "message-1",
        hiddenForMe: true,
      }),
    );
  });

  it("repeated Delete for Me requests stay idempotent and never become global", async () => {
    const socket = await bootSocket();
    await socket.handlers["delete-message"]({
      chatId: "chat-1",
      messageId: "message-1",
      mode: "me",
    });
    await socket.handlers["delete-message"]({
      chatId: "chat-1",
      messageId: "message-1",
      mode: "me",
    });

    // Unique (userId, messageId) makes the repeat a DB no-op; the handler
    // must never fall through to a global tombstone or a room broadcast.
    expect(prismaMock.messageHide.upsert).toHaveBeenCalledTimes(2);
    expect(prismaMock.message.update).not.toHaveBeenCalled();
    expect(fakeIo.__to).toHaveBeenCalledTimes(2);
    expect(fakeIo.__to).toHaveBeenCalledWith("socket-test");
    expect(fakeIo.__to).not.toHaveBeenCalledWith("chat-1");
  });
});

describe("socket pin-message authorization", () => {
  it("rejects a non-admin member without mutating or broadcasting", async () => {
    const socket = await bootSocket();
    await socket.handlers["pin-message"]({ chatId: "chat-1", messageId: "message-1" });

    expect(prismaMock.chat.update).not.toHaveBeenCalled();
    expect(fakeIo.__roomEmit).not.toHaveBeenCalled();
    expect(socket.emit).toHaveBeenCalledWith(
      "message-error",
      expect.objectContaining({ error: "Only admins can pin messages", chatId: "chat-1" }),
    );
  });

  it("rejects a pin when the message belongs to another chat", async () => {
    prismaMock.chatMember.findFirst.mockResolvedValue({
      id: "member-1",
      chatId: "chat-1",
      userId: "user-other",
      role: "admin",
    });
    prismaMock.message.findUnique.mockResolvedValue(baseMessage({ chatId: "chat-other" }));
    const socket = await bootSocket();
    await socket.handlers["pin-message"]({ chatId: "chat-1", messageId: "message-1" });

    expect(prismaMock.chat.update).not.toHaveBeenCalled();
    expect(fakeIo.__roomEmit).not.toHaveBeenCalled();
    expect(socket.emit).toHaveBeenCalledWith(
      "message-error",
      expect.objectContaining({ error: "Message not found", chatId: "chat-1" }),
    );
  });

  it("an admin member pinning a chat-local message updates the chat and broadcasts", async () => {
    prismaMock.chatMember.findFirst.mockResolvedValue({
      id: "member-1",
      chatId: "chat-1",
      userId: "user-other",
      role: "admin",
    });
    const socket = await bootSocket();
    await socket.handlers["pin-message"]({ chatId: "chat-1", messageId: "message-1" });

    expect(prismaMock.chat.update).toHaveBeenCalledWith({
      where: { id: "chat-1" },
      data: { pinnedMessageId: "message-1" },
    });
    expect(fakeIo.__to).toHaveBeenCalledWith("chat-1");
    expect(fakeIo.__roomEmit).toHaveBeenCalledWith(
      "message-pinned",
      expect.objectContaining({ chatId: "chat-1", messageId: "message-1" }),
    );
    expect(socket.emit).not.toHaveBeenCalled();
  });

  it("an admin may unpin without a message lookup", async () => {
    prismaMock.chatMember.findFirst.mockResolvedValue({
      id: "member-1",
      chatId: "chat-1",
      userId: "user-other",
      role: "admin",
    });
    const socket = await bootSocket();
    await socket.handlers["pin-message"]({ chatId: "chat-1", messageId: null });

    expect(prismaMock.message.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.chat.update).toHaveBeenCalledWith({
      where: { id: "chat-1" },
      data: { pinnedMessageId: null },
    });
    expect(fakeIo.__roomEmit).toHaveBeenCalledWith(
      "message-pinned",
      expect.objectContaining({ messageId: null }),
    );
  });
});

describe("REST DELETE /messages/:id sender rule stays enforced", () => {
  const messagesRouter = require("../src/routes/messages").default;

  let app: express.Express;
  beforeEach(() => {
    app = express();
    app.use(express.json());
    app.use("/api/messages", messagesRouter);
  });

  it("returns 403 for ?mode=everyone when the caller is not the sender", async () => {
    prismaMock.message.findUnique.mockResolvedValue(baseMessage({ senderId: "user-real-sender" }));
    const res = await request(app).delete("/api/messages/message-1?mode=everyone");
    expect(res.status).toBe(403);
    expect(prismaMock.message.update).not.toHaveBeenCalled();
  });
});
