import request from "supertest";
import express from "express";
import authRouter from "../src/routes/auth";
import devicesRouter from "../src/routes/devices";
import { cleanupDb, prisma } from "./setup";

const app = express();
app.use(express.json());
app.use("/api/auth", authRouter);
app.use("/api/devices", devicesRouter);

let token: string;
let userId: string;

beforeAll(async () => {
  process.env.JWT_SECRET = "test-secret-key-for-jest";
});

afterAll(async () => {
  await cleanupDb();
  await prisma.$disconnect();
});

beforeEach(async () => {
  await cleanupDb();
  const reg = await request(app)
    .post("/api/auth/register")
    .send({ username: "pairuser", email: "pair@example.com", password: "password123" });
  token = reg.body.token;
  userId = reg.body.user.id;
});

async function makeTicket() {
  const res = await request(app)
    .post("/api/devices/pair/request")
    .send({ deviceName: "Test Desktop", platform: "desktop" });
  expect(res.status).toBe(201);
  return res.body as { ticketId: string; code: string; qrPayload: string; expiresAt: string };
}

describe("POST /api/devices/pair/request", () => {
  it("issues a ticket with code and QR payload without auth", async () => {
    const t = await makeTicket();
    expect(t.ticketId).toBeDefined();
    expect(t.code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const payload = JSON.parse(t.qrPayload);
    expect(payload.app).toBe("flopram");
    expect(payload.ticket).toBe(t.ticketId);
    expect(payload.code).toBe(t.code);
  });
});

describe("GET /api/devices/pair/status", () => {
  it("reports pending for a fresh ticket", async () => {
    const t = await makeTicket();
    const res = await request(app).get(
      `/api/devices/pair/status?ticket=${t.ticketId}&code=${t.code}`
    );
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("pending");
  });

  it("rejects wrong code", async () => {
    const t = await makeTicket();
    const res = await request(app).get(
      `/api/devices/pair/status?ticket=${t.ticketId}&code=ZZZZ-ZZZZ`
    );
    expect(res.status).toBe(404);
  });

  it("requires ticket and code", async () => {
    const res = await request(app).get("/api/devices/pair/status");
    expect(res.status).toBe(400);
  });
});

describe("POST /api/devices/pair/approve + status handover", () => {
  it("approves, hands over a working companion token once, then consumes", async () => {
    const t = await makeTicket();

    const approve = await request(app)
      .post("/api/devices/pair/approve")
      .set("Authorization", `Bearer ${token}`)
      .send({ code: t.code.toLowerCase().replace("-", "") });
    expect(approve.status).toBe(200);
    expect(approve.body.device.id).toBeDefined();

    const first = await request(app).get(
      `/api/devices/pair/status?ticket=${t.ticketId}&code=${t.code}`
    );
    expect(first.status).toBe(200);
    expect(first.body.status).toBe("approved");
    expect(first.body.token).toBeDefined();
    expect(first.body.user.id).toBe(userId);
    const companionToken = first.body.token;

    const second = await request(app).get(
      `/api/devices/pair/status?ticket=${t.ticketId}&code=${t.code}`
    );
    expect(second.body.status).toBe("consumed");

    const me = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${companionToken}`);
    expect(me.status).toBe(200);
    expect(me.body.id).toBe(userId);
  });

  it("rejects unknown codes", async () => {
    const res = await request(app)
      .post("/api/devices/pair/approve")
      .set("Authorization", `Bearer ${token}`)
      .send({ code: "ZZZZ-ZZZZ" });
    expect(res.status).toBe(404);
  });

  it("rejects expired codes", async () => {
    const crypto = require("crypto");
    const code = "ABCD-EFGH";
    const hash = crypto.createHash("sha256").update("ABCDEFGH").digest("hex");
    await prisma.pairingTicket.create({
      data: {
        codeHash: hash,
        deviceName: "Old",
        platform: "web",
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    const res = await request(app)
      .post("/api/devices/pair/approve")
      .set("Authorization", `Bearer ${token}`)
      .send({ code });
    expect(res.status).toBe(410);
  });

  it("denies a ticket", async () => {
    const t = await makeTicket();
    const deny = await request(app)
      .post("/api/devices/pair/deny")
      .set("Authorization", `Bearer ${token}`)
      .send({ code: t.code });
    expect(deny.status).toBe(200);
    const status = await request(app).get(
      `/api/devices/pair/status?ticket=${t.ticketId}&code=${t.code}`
    );
    expect(status.body.status).toBe("denied");
  });

  it("kills the companion token when the device is revoked", async () => {
    const t = await makeTicket();
    const approve = await request(app)
      .post("/api/devices/pair/approve")
      .set("Authorization", `Bearer ${token}`)
      .send({ code: t.code });
    const deviceId = approve.body.device.id;
    const first = await request(app).get(
      `/api/devices/pair/status?ticket=${t.ticketId}&code=${t.code}`
    );
    const companionToken = first.body.token;

    const revoke = await request(app)
      .delete(`/api/auth/devices/${deviceId}`)
      .set("Authorization", `Bearer ${token}`);
    expect(revoke.status).toBe(200);

    const me = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${companionToken}`);
    expect(me.status).toBe(401);

    // Primary (legacy, no jti) token keeps working
    const stillOk = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);
    expect(stillOk.status).toBe(200);
  });
});
