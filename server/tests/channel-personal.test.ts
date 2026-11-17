import express from "express";
import request from "supertest";

/**
 * GET /channels/user/:userId/personal (profiles → "their channel").
 *
 * Runs without a database: Prisma, auth and upload middleware are replaced
 * with doubles so the real route logic runs:
 *
 *  - lazily auto-creates the viewed user's personal channel (matching
 *    /my-personal semantics) instead of 404ing
 *  - reports isFollowing for the REQUESTER (not the owner)
 *  - 404 for an unknown user
 */

jest.mock("@prisma/client", () => {
  const client = {
    user: { findUnique: jest.fn() },
    channel: {
      findFirst: jest.fn(),
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    channelFollower: { findUnique: jest.fn() },
  };
  return { PrismaClient: jest.fn(() => client) };
});

jest.mock("../src/middleware/auth", () => ({
  authenticate: (req: any, _res: any, next: any) => {
    req.userId = "requester-1";
    next();
  },
  AuthRequest: class {},
}));

jest.mock("../src/middleware/upload", () => ({
  upload: { single: () => (_req: any, _res: any, next: any) => next() },
  getUploadedFileUrl: jest.fn(),
}));

import { PrismaClient } from "@prisma/client";
import channelsRouter from "../src/routes/channels";

const prismaMock: any = new (PrismaClient as any)();

const app = express();
app.use(express.json());
app.use("/api/channels", channelsRouter);

const owner = { id: "owner-1", username: "alice", avatar: null };
const channel = {
  id: "ch-1",
  name: "alice's Channel",
  creatorId: "owner-1",
  isPersonal: true,
  creator: owner,
  _count: { followers: 1, messages: 3 },
};

beforeEach(() => {
  jest.clearAllMocks();
  prismaMock.user.findUnique.mockResolvedValue(owner);
});

describe("GET /api/channels/user/:userId/personal", () => {
  it("auto-creates the personal channel when the user has none", async () => {
    prismaMock.channel.findFirst.mockResolvedValue(null);
    prismaMock.channel.create.mockResolvedValue({ ...channel, _count: { followers: 0, messages: 0 } });
    prismaMock.channelFollower.findUnique.mockResolvedValue(null);

    const res = await request(app).get("/api/channels/user/owner-1/personal");

    expect(res.status).toBe(200);
    expect(res.body.id).toBe("ch-1");
    expect(res.body.isPersonal).toBe(true);
    // The requester does NOT automatically follow someone else's channel.
    expect(res.body.isFollowing).toBe(false);
    expect(prismaMock.channel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ creatorId: "owner-1", isPersonal: true }),
      }),
    );
  });

  it("returns the existing channel with requester follow state", async () => {
    prismaMock.channel.findFirst.mockResolvedValue(channel);
    prismaMock.channelFollower.findUnique.mockResolvedValue({ id: "f1" });

    const res = await request(app).get("/api/channels/user/owner-1/personal");

    expect(res.status).toBe(200);
    expect(res.body.isFollowing).toBe(true);
    expect(prismaMock.channel.create).not.toHaveBeenCalled();
    // Follow state must be checked for the requester, never the owner.
    expect(prismaMock.channelFollower.findUnique).toHaveBeenCalledWith({
      where: { channelId_userId: { channelId: "ch-1", userId: "requester-1" } },
    });
  });

  it("404s for an unknown user", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);

    const res = await request(app).get("/api/channels/user/ghost/personal");

    expect(res.status).toBe(404);
    expect(prismaMock.channel.findFirst).not.toHaveBeenCalled();
  });
});
