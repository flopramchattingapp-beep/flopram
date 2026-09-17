import request from "supertest";
import express from "express";
import webhookRouter from "../src/routes/paymentWebhooks";
import { registerProvider } from "../src/lib/payments";

/**
 * Webhook boundary tests (Stage 19). These paths resolve before any
 * database access, so they run honestly WITHOUT DATABASE_URL: any
 * accidental DB touch would surface as a 500, failing the exact-status
 * assertions below. Paths that need an attempt row remain
 * database-bound and are documented, not faked.
 */

const app = express();
app.use(webhookRouter);

const MOCK_KEY = "stage19-hook-mock";

registerProvider({
  key: MOCK_KEY,
  createPayment: async () => {
    throw new Error("not implemented");
  },
  verifyPayment: async () => {
    throw new Error("not implemented");
  },
  verifyWebhookSignature: () => false,
  parseWebhookEvent: () => null,
});

const prevProvider = process.env.PAYMENTS_PROVIDER;

afterEach(() => {
  if (prevProvider === undefined) delete process.env.PAYMENTS_PROVIDER;
  else process.env.PAYMENTS_PROVIDER = prevProvider;
});

describe("POST /webhooks/:provider (no database)", () => {
  it("404s unknown providers without touching the database", async () => {
    const res = await request(app)
      .post("/webhooks/no-such-provider")
      .set("Content-Type", "application/json")
      .send('{"event":"x"}');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Unknown provider" });
  });

  it("404s a registered adapter while nothing is configured", async () => {
    delete process.env.PAYMENTS_PROVIDER;
    const res = await request(app)
      .post(`/webhooks/${MOCK_KEY}`)
      .set("Content-Type", "application/json")
      .send('{"event":"x"}');
    // Same flat 404 — no configuration oracle, no database access.
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Unknown provider" });
  });

  it("404s when the configured provider is a different adapter", async () => {
    process.env.PAYMENTS_PROVIDER = "some-other-provider";
    const res = await request(app)
      .post(`/webhooks/${MOCK_KEY}`)
      .set("Content-Type", "application/json")
      .send('{"event":"x"}');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Unknown provider" });
  });

  it("normalizes the provider key then rejects bad signatures with 401", async () => {
    process.env.PAYMENTS_PROVIDER = MOCK_KEY;
    const res = await request(app)
      .post(`/webhooks/${MOCK_KEY.toUpperCase()}`)
      .set("Content-Type", "application/json")
      .set("X-Signature", "bogus")
      .send('{"event":"x"}');
    // Mixed-case URL resolved (normalization), then signature gate held.
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Invalid webhook signature" });
  });
});
