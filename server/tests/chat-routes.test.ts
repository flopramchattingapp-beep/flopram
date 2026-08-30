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
let token3: string;
let userId1: string;
let userId2: string;
let userId3: string;

beforeAll(async () => {
  process.env.JWT_SECRET = "test-secret-key-for-jest";

  const reg1 = await request(app)
    .post("/api/auth/register")
    .send({ username: "chatuser1", email: "chat1@example.com", password: "password123" });
  token1 = reg1.body.token;
  userId1 = reg1.body.user.id;

  const reg2 = await request(app)
    .post("/api/auth/register")
    .send({ username: "chatuser2", email: "chat2@example.com", password: "password123" });
  token2 = reg2.body.token;
  userId2 = reg2.body.user.id;

  const reg3 = await request(app)
    .post("/api/auth/register")
    .send({ username: "chatuser3", email: "chat3@example.com", password: "password123" });
  token3 = reg3.body.token;
  userId3 = reg3.body.user.id;
});

afterAll(async () => {
  await cleanupDb();
  await prisma.$disconnect();
});

beforeEach(async () => {
  await cleanupDb();
  const reg1 = await request(app)
    .post("/api/auth/register")
    .send({ username: "chatuser1", email: "chat1@example.com", password: "password123" });
  token1 = reg1.body.token;
  userId1 = reg1.body.user.id;

  const reg2 = await request(app)
    .post("/api/auth/register")
    .send({ username: "chatuser2", email: "chat2@example.com", password: "password123" });
  token2 = reg2.body.token;
  userId2 = reg2.body.user.id;

  const reg3 = await request(app)
    .post("/api/auth/register")
    .send({ username: "chatuser3", email: "chat3@example.com", password: "password123" });
  token3 = reg3.body.token;
  userId3 = reg3.body.user.id;
});

describe("POST /api/chats (create)", () => {
  it("should create a direct chat", async () => {
    const res = await request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${token1}`)
      .send({ participantId: userId2 });

    expect(res.status).toBe(201);
    expect(res.body.isGroup).toBe(false);
    expect(res.body.members).toHaveLength(2);
  });

  it("should return existing direct chat if one exists", async () => {
    await request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${token1}`)
      .send({ participantId: userId2 });

    const res = await request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${token1}`)
      .send({ participantId: userId2 });

    expect(res.status).toBe(200);
  });

  it("should create a group chat", async () => {
    const res = await request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${token1}`)
      .send({ isGroup: true, name: "Test Group", participantIds: [userId2, userId3] });

    expect(res.status).toBe(201);
    expect(res.body.isGroup).toBe(true);
    expect(res.body.name).toBe("Test Group");
    expect(res.body.members).toHaveLength(3);
  });

  it("should return 401 without token", async () => {
    const res = await request(app)
      .post("/api/chats")
      .send({ participantId: userId2 });

    expect(res.status).toBe(401);
  });
});

describe("GET /api/chats (list)", () => {
  it("should list user's chats", async () => {
    await request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${token1}`)
      .send({ participantId: userId2 });

    const res = await request(app)
      .get("/api/chats")
      .set("Authorization", `Bearer ${token1}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThanOrEqual(1);
  });

  it("should return empty list for new user", async () => {
    const res = await request(app)
      .get("/api/chats")
      .set("Authorization", `Bearer ${token1}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(0);
  });
});

describe("GET /api/chats/users", () => {
  it("should list all users except self", async () => {
    const res = await request(app)
      .get("/api/chats/users")
      .set("Authorization", `Bearer ${token1}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    const ids = res.body.map((u: any) => u.id);
    expect(ids).not.toContain(userId1);
    expect(ids).toContain(userId2);
  });
});

describe("Group management", () => {
  let groupId: string;

  beforeEach(async () => {
    const createRes = await request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${token1}`)
      .send({ isGroup: true, name: "Test Group", participantIds: [userId2] });
    groupId = createRes.body.id;
  });

  it("should update group name", async () => {
    const res = await request(app)
      .put(`/api/chats/${groupId}/group`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ name: "Renamed Group" });

    expect(res.status).toBe(200);
    expect(res.body.name).toBe("Renamed Group");
  });

  it("should update group description", async () => {
    const res = await request(app)
      .put(`/api/chats/${groupId}/group`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ description: "A test description" });

    expect(res.status).toBe(200);
    expect(res.body.description).toBe("A test description");
  });

  it("should return 403 if non-admin tries to edit", async () => {
    const res = await request(app)
      .put(`/api/chats/${groupId}/group`)
      .set("Authorization", `Bearer ${token2}`)
      .send({ name: "Hacked Name" });

    expect(res.status).toBe(403);
  });

  it("should add members", async () => {
    const res = await request(app)
      .post(`/api/chats/${groupId}/members`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ userIds: [userId3] });

    expect(res.status).toBe(200);
    expect(res.body.members).toHaveLength(3);
  });

  it("should not add already existing members", async () => {
    const res = await request(app)
      .post(`/api/chats/${groupId}/members`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ userIds: [userId2] });

    expect(res.status).toBe(400);
  });

  it("should remove a member", async () => {
    const res = await request(app)
      .delete(`/api/chats/${groupId}/members/${userId2}`)
      .set("Authorization", `Bearer ${token1}`);

    expect(res.status).toBe(200);
  });

  it("should return 403 if non-admin tries to remove", async () => {
    const res = await request(app)
      .delete(`/api/chats/${groupId}/members/${userId1}`)
      .set("Authorization", `Bearer ${token2}`);

    expect(res.status).toBe(403);
  });

  it("should allow member to remove themselves", async () => {
    const res = await request(app)
      .delete(`/api/chats/${groupId}/members/${userId2}`)
      .set("Authorization", `Bearer ${token2}`);

    expect(res.status).toBe(200);
  });

  it("should leave group", async () => {
    const res = await request(app)
      .post(`/api/chats/${groupId}/leave`)
      .set("Authorization", `Bearer ${token2}`);

    expect(res.status).toBe(200);
  });

  it("should delete group as admin", async () => {
    const res = await request(app)
      .delete(`/api/chats/${groupId}`)
      .set("Authorization", `Bearer ${token1}`);

    expect(res.status).toBe(200);
    expect(res.body.deleted).toBe(true);
  });

  it("should return 403 if non-admin tries to delete", async () => {
    const res = await request(app)
      .delete(`/api/chats/${groupId}`)
      .set("Authorization", `Bearer ${token2}`);

    expect(res.status).toBe(403);
  });
});

describe("Invite codes", () => {
  let groupId: string;

  beforeEach(async () => {
    const createRes = await request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${token1}`)
      .send({ isGroup: true, name: "Invite Group", participantIds: [userId2] });
    groupId = createRes.body.id;
  });

  it("should generate invite code", async () => {
    const res = await request(app)
      .post(`/api/chats/${groupId}/invite-code`)
      .set("Authorization", `Bearer ${token1}`);

    expect(res.status).toBe(200);
    expect(res.body.inviteCode).toBeDefined();
    expect(typeof res.body.inviteCode).toBe("string");
  });

  it("should return 403 if non-admin generates code", async () => {
    const res = await request(app)
      .post(`/api/chats/${groupId}/invite-code`)
      .set("Authorization", `Bearer ${token2}`);

    expect(res.status).toBe(403);
  });

  it("should join by invite code", async () => {
    const codeRes = await request(app)
      .post(`/api/chats/${groupId}/invite-code`)
      .set("Authorization", `Bearer ${token1}`);
    const code = codeRes.body.inviteCode;

    const res = await request(app)
      .post(`/api/chats/join/${code}`)
      .set("Authorization", `Bearer ${token3}`);

    expect(res.status).toBe(200);
    expect(res.body.members).toHaveLength(3);
  });

  it("should return 404 for invalid invite code", async () => {
    const res = await request(app)
      .post("/api/chats/join/invalidcode")
      .set("Authorization", `Bearer ${token3}`);

    expect(res.status).toBe(404);
  });
});

describe("Wallpaper", () => {
  let groupId: string;

  beforeEach(async () => {
    const createRes = await request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${token1}`)
      .send({ isGroup: true, name: "Wall Group", participantIds: [userId2] });
    groupId = createRes.body.id;
  });

  it("should set wallpaper", async () => {
    const res = await request(app)
      .put(`/api/chats/${groupId}/wallpaper`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ wallpaper: "https://example.com/bg.jpg" });

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it("should clear wallpaper", async () => {
    await request(app)
      .put(`/api/chats/${groupId}/wallpaper`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ wallpaper: "https://example.com/bg.jpg" });

    const res = await request(app)
      .put(`/api/chats/${groupId}/wallpaper`)
      .set("Authorization", `Bearer ${token1}`)
      .send({ wallpaper: null });

    expect(res.status).toBe(200);
  });

  it("should return 403 for non-member", async () => {
    const res = await request(app)
      .put(`/api/chats/${groupId}/wallpaper`)
      .set("Authorization", `Bearer ${token3}`)
      .send({ wallpaper: "https://example.com/bg.jpg" });

    expect(res.status).toBe(403);
  });
});
