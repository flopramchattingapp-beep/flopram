import request from "supertest";
import express from "express";
import authRouter from "../src/routes/auth";
import chatsRouter from "../src/routes/chats";
import messagesRouter from "../src/routes/messages";
import { cleanupDb, prisma } from "./setup";

const app = express();
app.use(express.json());
app.use("/api/auth", authRouter);
app.use("/api/chats", chatsRouter);
app.use("/api/messages", messagesRouter);

let token1: string;
let token2: string;
let userId1: string;
let userId2: string;
let chatId: string;

beforeAll(async () => {
  process.env.JWT_SECRET = "test-secret-key-for-jest";
});

afterAll(async () => {
  await cleanupDb();
  await prisma.$disconnect();
});

beforeEach(async () => {
  await cleanupDb();
  const reg1 = await request(app)
    .post("/api/auth/register")
    .send({ username: "msguser1", email: "msg1@example.com", password: "password123" });
  token1 = reg1.body.token;
  userId1 = reg1.body.user.id;

  const reg2 = await request(app)
    .post("/api/auth/register")
    .send({ username: "msguser2", email: "msg2@example.com", password: "password123" });
  token2 = reg2.body.token;
  userId2 = reg2.body.user.id;

  const chatRes = await request(app)
    .post("/api/chats")
    .set("Authorization", `Bearer ${token1}`)
    .send({ participantId: userId2 });
  chatId = chatRes.body.id;
});

describe("POST /api/messages/:chatId (send)", () => {
  it("should send a text message", async () => {
    const res = await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "Hello World" });

    expect(res.status).toBe(201);
    expect(res.body.text).toBe("Hello World");
    expect(res.body.sender.id).toBe(userId1);
    expect(res.body.chatId).toBe(chatId);
  });

  it("should send a message with reply", async () => {
    const first = await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "First message" });

    const res = await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token2}`)
      .send({ text: "Reply message", replyToId: first.body.id });

    expect(res.status).toBe(201);
    expect(res.body.replyToId).toBe(first.body.id);
    expect(res.body.replyTo).toBeDefined();
    expect(res.body.replyTo.text).toBe("First message");
  });

  it("should send a message with location data", async () => {
    const res = await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "My location", locationData: JSON.stringify({ lat: 40.7128, lng: -74.006 }) });

    expect(res.status).toBe(201);
    expect(res.body.locationData).toBeDefined();
  });

  it("should send a message with contact data", async () => {
    const res = await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "Contact", contactData: JSON.stringify({ name: "John", phone: "+1234567890" }) });

    expect(res.status).toBe(201);
    expect(res.body.contactData).toBeDefined();
  });

  it("should return 403 for non-member", async () => {
    const reg3 = await request(app)
      .post("/api/auth/register")
      .send({ username: "outsider", email: "out@example.com", password: "password123" });

    const res = await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${reg3.body.token}`)
      .send({ text: "I should not be here" });

    expect(res.status).toBe(403);
  });
});

describe("GET /api/messages/:chatId (list)", () => {
  it("should list messages in order", async () => {
    await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "Message 1" });
    await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token2}`)
      .send({ text: "Message 2" });

    const res = await request(app)
      .get(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBe(2);
    expect(res.body[0].text).toBe("Message 1");
    expect(res.body[1].text).toBe("Message 2");
  });

  it("should search messages with query", async () => {
    await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "Hello World" });
    await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token2}`)
      .send({ text: "Goodbye World" });

    const res = await request(app)
      .get(`/api/messages/${chatId}?q=Hello`)
      .set("Authorization", `Bearer ${token1}`);

    expect(res.status).toBe(200);
    expect(res.body.length).toBe(1);
    expect(res.body[0].text).toBe("Hello World");
  });

  it("should not include deleted messages", async () => {
    const msg = await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "To be deleted" });

    await request(app)
      .delete(`/api/messages/${msg.body.id}?mode=everyone`)
      .set("Authorization", `Bearer ${token1}`);

    const res = await request(app)
      .get(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`);

    expect(res.body.length).toBe(0);
  });
});

describe("DELETE /api/messages/:id", () => {
  it("should delete for everyone", async () => {
    const msg = await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "Delete me" });

    const res = await request(app)
      .delete(`/api/messages/${msg.body.id}?mode=everyone`)
      .set("Authorization", `Bearer ${token1}`);

    expect(res.status).toBe(200);
    expect(res.body.deletedForEveryone).toBe(true);
    expect(res.body.text).toBe("This message was deleted");
  });

  it("should not allow non-sender to delete for everyone", async () => {
    const msg = await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "My message" });

    const res = await request(app)
      .delete(`/api/messages/${msg.body.id}?mode=everyone`)
      .set("Authorization", `Bearer ${token2}`);

    expect(res.status).toBe(403);
  });

  it("should hide for me", async () => {
    const msg = await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "Delete for me" });

    const res = await request(app)
      .delete(`/api/messages/${msg.body.id}?mode=me`)
      .set("Authorization", `Bearer ${token2}`);

    expect(res.status).toBe(200);
    expect(res.body.hiddenForMe).toBe(true);
  });

  it("should hide only for me across message results and the chat preview", async () => {
    const previous = await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "Previous visible message" });
    const msg = await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "Secret hidden image" });
    await prisma.message.update({
      where: { id: msg.body.id },
      data: { type: "image", fileUrl: "/uploads/hidden.png", createdAt: new Date(Date.now() + 1000) },
    });

    const deletion = await request(app)
      .delete(`/api/messages/${msg.body.id}?mode=me`)
      .set("Authorization", `Bearer ${token1}`);

    expect(deletion.status).toBe(200);
    expect(deletion.body).toMatchObject({ ok: true, hiddenForMe: true, id: msg.body.id });
    const stored = await prisma.message.findUnique({ where: { id: msg.body.id } });
    expect(stored).toMatchObject({ text: "Secret hidden image", deletedForEveryone: false, type: "image" });
    expect(await prisma.messageHide.count({ where: { userId: userId1, messageId: msg.body.id } })).toBe(1);

    const historyForMe = await request(app)
      .get(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`);
    expect(historyForMe.body.map((message: any) => message.id)).toEqual([previous.body.id]);

    const historyForOther = await request(app)
      .get(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token2}`);
    expect(historyForOther.body.map((message: any) => message.id)).toContain(msg.body.id);

    const searchForMe = await request(app)
      .get("/api/messages/search?q=Secret")
      .set("Authorization", `Bearer ${token1}`);
    expect(searchForMe.body).toHaveLength(0);
    const searchForOther = await request(app)
      .get("/api/messages/search?q=Secret")
      .set("Authorization", `Bearer ${token2}`);
    expect(searchForOther.body.map((message: any) => message.id)).toContain(msg.body.id);

    const mediaForMe = await request(app)
      .get(`/api/messages/media/${chatId}`)
      .set("Authorization", `Bearer ${token1}`);
    expect(mediaForMe.body).toHaveLength(0);
    const mediaForOther = await request(app)
      .get(`/api/messages/media/${chatId}`)
      .set("Authorization", `Bearer ${token2}`);
    expect(mediaForOther.body.map((message: any) => message.id)).toContain(msg.body.id);

    const exportForMe = await request(app)
      .get(`/api/messages/export/${chatId}`)
      .set("Authorization", `Bearer ${token1}`);
    expect(exportForMe.body.messages.map((message: any) => message.id)).not.toContain(msg.body.id);
    const exportForOther = await request(app)
      .get(`/api/messages/export/${chatId}`)
      .set("Authorization", `Bearer ${token2}`);
    expect(exportForOther.body.messages.map((message: any) => message.id)).toContain(msg.body.id);

    const chatsForMe = await request(app)
      .get("/api/chats")
      .set("Authorization", `Bearer ${token1}`);
    expect(chatsForMe.body.find((chat: any) => chat.id === chatId).lastMessage.id).toBe(previous.body.id);
    const chatsForOther = await request(app)
      .get("/api/chats")
      .set("Authorization", `Bearer ${token2}`);
    expect(chatsForOther.body.find((chat: any) => chat.id === chatId).lastMessage.id).toBe(msg.body.id);
  });

  it("should reject per-user hiding by a non-member", async () => {
    const msg = await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "Member-only hide" });
    const outsider = await request(app)
      .post("/api/auth/register")
      .send({ username: "hideoutsider", email: "hideoutsider@example.com", password: "password123" });

    const res = await request(app)
      .delete(`/api/messages/${msg.body.id}?mode=me`)
      .set("Authorization", `Bearer ${outsider.body.token}`);

    expect(res.status).toBe(403);
    expect(await prisma.messageHide.count({ where: { messageId: msg.body.id } })).toBe(0);
  });

  it("should return 404 for non-existent message", async () => {
    const res = await request(app)
      .delete("/api/messages/nonexistent?mode=everyone")
      .set("Authorization", `Bearer ${token1}`);

    expect(res.status).toBe(404);
  });
});

describe("PUT /api/messages/:id/react", () => {
  it("should add reaction", async () => {
    const msg = await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "React to this" });

    const res = await request(app)
      .put(`/api/messages/${msg.body.id}/react`)
      .set("Authorization", `Bearer ${token2}`)
      .send({ emoji: "👍" });

    expect(res.status).toBe(200);
    const reactions = JSON.parse(res.body.reactions);
    expect(reactions[userId2]).toBe("👍");
  });

  it("should toggle reaction off", async () => {
    const msg = await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "Toggle reaction" });

    await request(app)
      .put(`/api/messages/${msg.body.id}/react`)
      .set("Authorization", `Bearer ${token2}`)
      .send({ emoji: "👍" });

    const res = await request(app)
      .put(`/api/messages/${msg.body.id}/react`)
      .set("Authorization", `Bearer ${token2}`)
      .send({ emoji: "👍" });

    expect(res.status).toBe(200);
    const reactions = JSON.parse(res.body.reactions);
    expect(reactions[userId2]).toBeUndefined();
  });
});

describe("POST /api/messages/forward/:id", () => {
  it("should forward message to another chat", async () => {
    const reg3 = await request(app)
      .post("/api/auth/register")
      .send({ username: "fwduser", email: "fwd@example.com", password: "password123" });

    const chat2Res = await request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${token1}`)
      .send({ participantId: reg3.body.user.id });
    const chat2Id = chat2Res.body.id;

    const msg = await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "Forward me" });

    const res = await request(app)
      .post(`/api/messages/forward/${msg.body.id}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ targetChatIds: [chat2Id] });

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBe(1);
    expect(res.body[0].text).toBe("Forward me");
  });

  it("should return 400 without targetChatIds", async () => {
    const msg = await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "Test" });

    const res = await request(app)
      .post(`/api/messages/forward/${msg.body.id}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({});

    expect(res.status).toBe(400);
  });
});

describe("PUT /api/messages/:id/star", () => {
  it("should star and unstar a message", async () => {
    const msg = await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "Star me" });

    const starRes = await request(app)
      .put(`/api/messages/${msg.body.id}/star`)
      .set("Authorization", `Bearer ${token1}`);

    expect(starRes.status).toBe(200);
    expect(starRes.body.starred).toBe(true);

    const unstarRes = await request(app)
      .put(`/api/messages/${msg.body.id}/star`)
      .set("Authorization", `Bearer ${token1}`);

    expect(unstarRes.status).toBe(200);
    expect(unstarRes.body.starred).toBe(false);
  });
});

describe("GET /api/messages/starred/:userId", () => {
  it("should list starred messages", async () => {
    const msg = await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "Star me" });

    await request(app)
      .put(`/api/messages/${msg.body.id}/star`)
      .set("Authorization", `Bearer ${token1}`);

    const res = await request(app)
      .get(`/api/messages/starred/${userId1}`)
      .set("Authorization", `Bearer ${token1}`);

    expect(res.status).toBe(200);
    expect(res.body.length).toBe(1);
    expect(res.body[0].text).toBe("Star me");
  });
});

describe("PUT /api/messages/pin/:chatId/:messageId", () => {
  let groupChatId: string;

  beforeEach(async () => {
    const groupRes = await request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${token1}`)
      .send({ isGroup: true, name: "Pin Group", participantIds: [userId2] });
    groupChatId = groupRes.body.id;
  });

  it("should pin a message as admin", async () => {
    const msg = await request(app)
      .post(`/api/messages/${groupChatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "Pin me" });

    const res = await request(app)
      .put(`/api/messages/pin/${groupChatId}/${msg.body.id}`)
      .set("Authorization", `Bearer ${token1}`);

    expect(res.status).toBe(200);
    expect(res.body.pinnedMessageId).toBe(msg.body.id);
  });

  it("should unpin a message", async () => {
    const msg = await request(app)
      .post(`/api/messages/${groupChatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "Pin me" });

    await request(app)
      .put(`/api/messages/pin/${groupChatId}/${msg.body.id}`)
      .set("Authorization", `Bearer ${token1}`);

    const res = await request(app)
      .put(`/api/messages/pin/${groupChatId}/null`)
      .set("Authorization", `Bearer ${token1}`);

    expect(res.status).toBe(200);
    expect(res.body.pinnedMessageId).toBeNull();
  });

  it("should return 403 for non-admin", async () => {
    const msg = await request(app)
      .post(`/api/messages/${groupChatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "Pin me" });

    const res = await request(app)
      .put(`/api/messages/pin/${groupChatId}/${msg.body.id}`)
      .set("Authorization", `Bearer ${token2}`);

    expect(res.status).toBe(403);
  });
});

describe("PUT /api/messages/mute/:chatId", () => {
  it("should mute a chat", async () => {
    const res = await request(app)
      .put(`/api/messages/mute/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ isMuted: true });

    expect(res.status).toBe(200);
    expect(res.body.isMuted).toBe(true);
  });

  it("should unmute a chat", async () => {
    await request(app)
      .put(`/api/messages/mute/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ isMuted: true });

    const res = await request(app)
      .put(`/api/messages/mute/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ isMuted: false });

    expect(res.status).toBe(200);
    expect(res.body.isMuted).toBe(false);
  });
});

describe("POST /api/messages/poll/:chatId", () => {
  it("should create a poll", async () => {
    const res = await request(app)
      .post(`/api/messages/poll/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ question: "Favorite color?", options: ["Red", "Blue", "Green"] });

    expect(res.status).toBe(201);
    expect(res.body.question).toBe("Favorite color?");
    expect(JSON.parse(res.body.options)).toEqual(["Red", "Blue", "Green"]);
  });

  it("should return 400 with less than 2 options", async () => {
    const res = await request(app)
      .post(`/api/messages/poll/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ question: "Question?", options: ["Only one"] });

    expect(res.status).toBe(400);
  });

  it("should return 400 without question", async () => {
    const res = await request(app)
      .post(`/api/messages/poll/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ question: "", options: ["A", "B"] });

    expect(res.status).toBe(400);
  });
});

describe("PUT /api/messages/poll/vote/:pollId", () => {
  it("should vote on a poll", async () => {
    const pollRes = await request(app)
      .post(`/api/messages/poll/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ question: "Vote test?", options: ["Yes", "No"] });
    const pollId = pollRes.body.id;

    const res = await request(app)
      .put(`/api/messages/poll/vote/${pollId}`)
      .set("Authorization", `Bearer ${token2}`)
      .send({ optionIndex: 0 });

    expect(res.status).toBe(200);
    expect(res.body.votes).toHaveLength(1);
    expect(res.body.votes[0].optionIndex).toBe(0);
  });

  it("should update vote", async () => {
    const pollRes = await request(app)
      .post(`/api/messages/poll/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ question: "Update vote?", options: ["A", "B"] });
    const pollId = pollRes.body.id;

    await request(app)
      .put(`/api/messages/poll/vote/${pollId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ optionIndex: 0 });

    const res = await request(app)
      .put(`/api/messages/poll/vote/${pollId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ optionIndex: 1 });

    expect(res.status).toBe(200);
    expect(res.body.votes).toHaveLength(1);
    expect(res.body.votes[0].optionIndex).toBe(1);
  });
});

describe("GET /api/messages/media/:chatId", () => {
  it("should return media messages", async () => {
    await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "text message" });

    const res = await request(app)
      .get(`/api/messages/media/${chatId}`)
      .set("Authorization", `Bearer ${token1}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });
});

describe("GET /api/messages/export/:chatId", () => {
  it("should export chat as JSON", async () => {
    await request(app)
      .post(`/api/messages/${chatId}`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ text: "Export me" });

    const res = await request(app)
      .get(`/api/messages/export/${chatId}`)
      .set("Authorization", `Bearer ${token1}`);

    expect(res.status).toBe(200);
    expect(res.body.messages).toBeDefined();
    expect(res.body.exportedAt).toBeDefined();
  });
});
