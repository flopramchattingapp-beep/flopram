import request from "supertest";
import express from "express";
import authRouter from "../src/routes/auth";
import { cleanupDb, createUser, prisma } from "./setup";

const app = express();
app.use(express.json());
app.use("/api/auth", authRouter);

beforeAll(async () => {
  process.env.JWT_SECRET = "test-secret-key-for-jest";
});

beforeEach(async () => {
  await cleanupDb();
});

afterAll(async () => {
  await cleanupDb();
  await prisma.$disconnect();
});

afterEach(async () => {
  await cleanupDb();
});

describe("POST /api/auth/register", () => {
  it("should register a new user", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ username: "testuser", email: "test@example.com", password: "password123" });

    expect(res.status).toBe(201);
    expect(res.body.user).toBeDefined();
    expect(res.body.user.username).toBe("testuser");
    expect(res.body.user.email).toBe("test@example.com");
    expect(res.body.token).toBeDefined();
  });

  it("should return 400 for invalid email", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ username: "testuser", email: "not-an-email", password: "password123" });

    expect(res.status).toBe(400);
  });

  it("should return 400 for short password", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ username: "testuser", email: "test@example.com", password: "123" });

    expect(res.status).toBe(400);
  });

  it("should return 400 for short username", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ username: "ab", email: "test@example.com", password: "password123" });

    expect(res.status).toBe(400);
  });

  it("should return 400 for duplicate email", async () => {
    await request(app)
      .post("/api/auth/register")
      .send({ username: "user1", email: "dup@example.com", password: "password123" });

    const res = await request(app)
      .post("/api/auth/register")
      .send({ username: "user2", email: "dup@example.com", password: "password123" });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("Email");
  });

  it("should return 400 for duplicate username", async () => {
    await request(app)
      .post("/api/auth/register")
      .send({ username: "dupeuser", email: "a@example.com", password: "password123" });

    const res = await request(app)
      .post("/api/auth/register")
      .send({ username: "dupeuser", email: "b@example.com", password: "password123" });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("Username");
  });

  it("should not return password in response", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ username: "testuser", email: "test@example.com", password: "password123" });

    expect(res.body.user.password).toBeUndefined();
  });
});

describe("POST /api/auth/login", () => {
  beforeEach(async () => {
    await request(app)
      .post("/api/auth/register")
      .send({ username: "logintest", email: "login@example.com", password: "password123" });
  });

  it("should login with correct credentials", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "login@example.com", password: "password123" });

    expect(res.status).toBe(200);
    expect(res.body.user).toBeDefined();
    expect(res.body.user.email).toBe("login@example.com");
    expect(res.body.token).toBeDefined();
  });

  it("should return 400 for wrong password", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "login@example.com", password: "wrongpassword" });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Invalid credentials");
  });

  it("should return 400 for non-existent email", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "nonexistent@example.com", password: "password123" });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Invalid credentials");
  });
});

describe("GET /api/auth/me", () => {
  let token: string;

  beforeEach(async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ username: "metest", email: "me@example.com", password: "password123" });
    token = res.body.token;
  });

  it("should return current user", async () => {
    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.username).toBe("metest");
    expect(res.body.email).toBe("me@example.com");
  });

  it("should return 401 without token", async () => {
    const res = await request(app).get("/api/auth/me");
    expect(res.status).toBe(401);
  });

  it("should return 401 with invalid token", async () => {
    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", "Bearer invalid-token");
    expect(res.status).toBe(401);
  });
});

describe("PUT /api/auth/profile", () => {
  let token: string;

  beforeEach(async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ username: "profiletest", email: "profile@example.com", password: "password123" });
    token = res.body.token;
  });

  it("should update username", async () => {
    const res = await request(app)
      .put("/api/auth/profile")
      .set("Authorization", `Bearer ${token}`)
      .send({ username: "newname" });

    expect(res.status).toBe(200);
    expect(res.body.username).toBe("newname");
  });

  it("should update phone", async () => {
    const res = await request(app)
      .put("/api/auth/profile")
      .set("Authorization", `Bearer ${token}`)
      .send({ phone: "+1234567890" });

    expect(res.status).toBe(200);
    expect(res.body.phone).toBe("+1234567890");
  });

  it("should update privacy settings", async () => {
    const res = await request(app)
      .put("/api/auth/profile")
      .set("Authorization", `Bearer ${token}`)
      .send({ showReadReceipts: false, lastSeenVisibility: "nobody" });

    expect(res.status).toBe(200);
    expect(res.body.showReadReceipts).toBe(false);
    expect(res.body.lastSeenVisibility).toBe("nobody");
  });

  it("should return 401 without token", async () => {
    const res = await request(app)
      .put("/api/auth/profile")
      .send({ username: "newname" });

    expect(res.status).toBe(401);
  });
});

describe("PUT /api/auth/app-lock", () => {
  let token: string;

  beforeEach(async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ username: "locktest", email: "lock@example.com", password: "password123" });
    token = res.body.token;
  });

  it("should enable app lock with PIN", async () => {
    const res = await request(app)
      .put("/api/auth/app-lock")
      .set("Authorization", `Bearer ${token}`)
      .send({ enabled: true, pin: "1234" });

    expect(res.status).toBe(200);
    expect(res.body.appLockEnabled).toBe(true);
  });

  it("should return 400 when enabling without PIN", async () => {
    const res = await request(app)
      .put("/api/auth/app-lock")
      .set("Authorization", `Bearer ${token}`)
      .send({ enabled: true });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("PIN");
  });

  it("should disable app lock", async () => {
    await request(app)
      .put("/api/auth/app-lock")
      .set("Authorization", `Bearer ${token}`)
      .send({ enabled: true, pin: "1234" });

    const res = await request(app)
      .put("/api/auth/app-lock")
      .set("Authorization", `Bearer ${token}`)
      .send({ enabled: false });

    expect(res.status).toBe(200);
    expect(res.body.appLockEnabled).toBe(false);
  });
});

describe("POST /api/auth/app-lock/verify", () => {
  beforeEach(async () => {
    const reg = await request(app)
      .post("/api/auth/register")
      .send({ username: "verifytest", email: "verify@example.com", password: "password123" });
    const token = reg.body.token;

    await request(app)
      .put("/api/auth/app-lock")
      .set("Authorization", `Bearer ${token}`)
      .send({ enabled: true, pin: "5678" });
  });

  it("should verify correct PIN", async () => {
    const res = await request(app)
      .post("/api/auth/app-lock/verify")
      .send({ email: "verify@example.com", pin: "5678" });

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it("should reject incorrect PIN", async () => {
    const res = await request(app)
      .post("/api/auth/app-lock/verify")
      .send({ email: "verify@example.com", pin: "0000" });

    expect(res.status).toBe(401);
  });

  it("should return 400 for user without app lock", async () => {
    const res = await request(app)
      .post("/api/auth/app-lock/verify")
      .send({ email: "nolock@example.com", pin: "1234" });

    expect(res.status).toBe(400);
  });
});

describe("GET /api/auth/devices", () => {
  it("should list the current device session", async () => {
    const reg = await request(app)
      .post("/api/auth/register")
      .send({ username: "devicetest", email: "device@example.com", password: "password123" });

    const res = await request(app)
      .get("/api/auth/devices")
      .set("Authorization", `Bearer ${reg.body.token}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.some((device: any) => device.isCurrent)).toBe(true);

    const session = await prisma.deviceSession.findFirst({ where: { userId: reg.body.user.id } });
    expect(session).not.toBeNull();
  });
});

describe("DELETE /api/auth/devices/:id", () => {
  it("should revoke a linked device session", async () => {
    const reg = await request(app)
      .post("/api/auth/register")
      .send({ username: "revoketest", email: "revoke@example.com", password: "password123" });

    const session = await prisma.deviceSession.findFirst({ where: { userId: reg.body.user.id } });
    expect(session).not.toBeNull();

    const res = await request(app)
      .delete(`/api/auth/devices/${session!.id}`)
      .set("Authorization", `Bearer ${reg.body.token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const removed = await prisma.deviceSession.findUnique({ where: { id: session!.id } });
    expect(removed).toBeNull();
  });
});

describe("DELETE /api/auth/account", () => {
  it("should delete user account", async () => {
    const reg = await request(app)
      .post("/api/auth/register")
      .send({ username: "deletetest", email: "delete@example.com", password: "password123" });
    const token = reg.body.token;
    const userId = reg.body.user.id;

    const res = await request(app)
      .delete("/api/auth/account")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);

    const user = await prisma.user.findUnique({ where: { id: userId } });
    expect(user).toBeNull();
  });
});
