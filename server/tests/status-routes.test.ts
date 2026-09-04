import request from "supertest";
import express from "express";
import authRouter from "../src/routes/auth";
import statusesRouter from "../src/routes/statuses";
import { cleanupDb, prisma } from "./setup";

const app = express();
app.use(express.json());
app.use("/api/auth", authRouter);
app.use("/api/statuses", statusesRouter);

let token1: string;
let token2: string;
let userId1: string;
let userId2: string;
let statusId: string;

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
    .send({ username: "liker1", email: "liker1@example.com", password: "password123" });
  token1 = reg1.body.token;
  userId1 = reg1.body.user.id;

  const reg2 = await request(app)
    .post("/api/auth/register")
    .send({ username: "liker2", email: "liker2@example.com", password: "password123" });
  token2 = reg2.body.token;
  userId2 = reg2.body.user.id;

  const status = await prisma.status.create({
    data: {
      text: "Hello status",
      userId: userId1,
      expiresAt: new Date(Date.now() + 86400000),
    },
  });
  statusId = status.id;
});

describe("POST /api/statuses/:id/like", () => {
  it("should like another user's status", async () => {
    const res = await request(app)
      .post(`/api/statuses/${statusId}/like`)
      .set("Authorization", `Bearer ${token2}`);
    expect(res.status).toBe(200);
    expect(res.body.liked).toBe(true);
    expect(res.body.count).toBe(1);
  });

  it("should unlike on second toggle", async () => {
    await request(app)
      .post(`/api/statuses/${statusId}/like`)
      .set("Authorization", `Bearer ${token2}`);
    const res = await request(app)
      .post(`/api/statuses/${statusId}/like`)
      .set("Authorization", `Bearer ${token2}`);
    expect(res.status).toBe(200);
    expect(res.body.liked).toBe(false);
    expect(res.body.count).toBe(0);
  });

  it("should reject liking your own status", async () => {
    const res = await request(app)
      .post(`/api/statuses/${statusId}/like`)
      .set("Authorization", `Bearer ${token1}`);
    expect(res.status).toBe(400);
  });

  it("should 404 for unknown status", async () => {
    const res = await request(app)
      .post(`/api/statuses/00000000-0000-0000-0000-000000000000/like`)
      .set("Authorization", `Bearer ${token2}`);
    expect(res.status).toBe(404);
  });

  it("should require auth", async () => {
    const res = await request(app).post(`/api/statuses/${statusId}/like`);
    expect(res.status).toBe(401);
  });

  it("should expose liked flag and like counts in list", async () => {
    await request(app)
      .post(`/api/statuses/${statusId}/like`)
      .set("Authorization", `Bearer ${token2}`);
    const res = await request(app)
      .get("/api/statuses")
      .set("Authorization", `Bearer ${token2}`);
    expect(res.status).toBe(200);
    const group = res.body.find((g: any) => g.userId === userId1);
    expect(group).toBeDefined();
    const status = group.statuses.find((s: any) => s.id === statusId);
    expect(status.liked).toBe(true);
    expect(status._count.likes).toBe(1);
  });
});

describe("DELETE /api/statuses/:id", () => {
  it("should let the owner delete their status", async () => {
    const res = await request(app)
      .delete(`/api/statuses/${statusId}`)
      .set("Authorization", `Bearer ${token1}`);
    expect(res.status).toBe(200);
  });

  it("should not let others delete the status", async () => {
    const res = await request(app)
      .delete(`/api/statuses/${statusId}`)
      .set("Authorization", `Bearer ${token2}`);
    expect(res.status).toBe(404);
  });
});
