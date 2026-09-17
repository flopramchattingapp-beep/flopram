import {
  TX_EVENT_KINDS,
  humanizeStatus,
  orderCreatedKey,
  orderStatusKey,
  bookingCreatedKey,
  bookingStatusKey,
  paymentOutcomeKey,
  orderCreatedCopy,
  orderStatusCopy,
  bookingCreatedCopy,
  bookingStatusCopy,
  paymentSucceededCopy,
  paymentFailedCopy,
  toPublicTxEvent,
  recordTransactionEvent,
  parseListLimit,
} from "../src/lib/transactionEvents";

/**
 * Transaction events (Stage 18). The persistence + route paths need a
 * database (unavailable here), so these tests lock every pure,
 * security-relevant property instead: deterministic identity, recipient
 * derivation discipline is structural (no recipient input exists in the
 * helper signatures — verified by inspection in review), copy honesty,
 * and the DTO allowlist. Callers pass only server-derived rows.
 */

describe("transaction event keys (deterministic identity)", () => {
  it("derives the same key for the same transition, always", () => {
    expect(orderCreatedKey("o1")).toBe("order:o1:created");
    expect(orderCreatedKey("o1")).toBe(orderCreatedKey("o1"));
    expect(orderStatusKey("o1", "CONFIRMED")).toBe("order:o1:status:CONFIRMED");
    expect(bookingCreatedKey("b1")).toBe("booking:b1:created");
    expect(bookingStatusKey("b1", "CANCELLED")).toBe("booking:b1:status:CANCELLED");
    expect(paymentOutcomeKey("a1", "succeeded")).toBe("payment:a1:succeeded");
    expect(paymentOutcomeKey("a1", "failed")).toBe("payment:a1:failed");
  });

  it("never embeds timestamps or randomness", () => {
    const keys = [
      orderCreatedKey("o1"),
      orderStatusKey("o1", "CONFIRMED"),
      bookingStatusKey("b1", "NO_SHOW"),
      paymentOutcomeKey("a1", "failed"),
    ];
    for (const k of keys) {
      expect(k).not.toMatch(/\d{13}/); // no epoch millis
      expect(k).not.toMatch(/[a-f0-9]{8}-/); // no uuid fragment
    }
  });

  it("separates outcomes and entities (no cross-talk)", () => {
    expect(paymentOutcomeKey("a1", "succeeded")).not.toBe(paymentOutcomeKey("a1", "failed"));
    expect(orderCreatedKey("x")).not.toBe(bookingCreatedKey("x"));
    expect(orderStatusKey("o1", "CONFIRMED")).not.toBe(orderStatusKey("o1", "CANCELLED"));
  });

  it("exposes exactly the six allowlisted kinds", () => {
    expect([...TX_EVENT_KINDS].sort()).toEqual(
      [
        "ORDER_CREATED",
        "ORDER_STATUS_CHANGED",
        "BOOKING_CREATED",
        "BOOKING_STATUS_CHANGED",
        "PAYMENT_SUCCEEDED",
        "PAYMENT_FAILED",
      ].sort()
    );
  });
});

describe("humanizeStatus", () => {
  it("renders statuses factually", () => {
    expect(humanizeStatus("CONFIRMED")).toBe("Confirmed");
    expect(humanizeStatus("NO_SHOW")).toBe("No show");
    expect(humanizeStatus("IN_PROGRESS")).toBe("In progress");
  });

  it("never throws on junk", () => {
    expect(humanizeStatus("")).toBe("updated");
    expect(humanizeStatus(null)).toBe("updated");
    expect(humanizeStatus(42)).toBe("updated");
  });
});

describe("event copy (factual, no hype)", () => {
  it("order copy names reference, items, and server total", () => {
    const c = orderCreatedCopy({
      orderNumber: "FP-ABC",
      status: "PENDING",
      totalCents: 5000,
      currency: "USD",
      itemCount: 2,
      businessName: null,
      customerName: "pat",
    });
    expect(c.title).toBe("New order received");
    expect(c.body).toContain("FP-ABC");
    expect(c.body).toContain("2 items");
    expect(c.body).toContain("USD 50.00");
  });

  it("order status copy never claims payment or delivery", () => {
    const c = orderStatusCopy({
      orderNumber: "FP-ABC",
      status: "READY",
      totalCents: 5000,
      currency: "USD",
      itemCount: 1,
      businessName: "Ada Salon",
      customerName: null,
    });
    expect(c.title).toBe("Order FP-ABC ready");
    expect(c.title).not.toMatch(/paid|delivered|guaranteed|instant/i);
    expect(c.body).toContain("Ada Salon");
  });

  it("booking copy carries service, ISO time, and zone", () => {
    const c = bookingCreatedCopy({
      bookingNumber: "BK-ABC",
      status: "REQUESTED",
      serviceName: "Fade",
      startAt: "2026-03-01T10:00:00.000Z",
      timezone: "Africa/Kampala",
      businessName: null,
      customerName: "pat",
    });
    expect(c.title).toBe("New booking request");
    expect(c.body).toContain("Fade");
    expect(c.body).toContain("2026-03-01T10:00:00.000Z");
    expect(c.body).toContain("Africa/Kampala");
  });

  it("payment copy uses authoritative amounts, never refund language", () => {
    const ok = paymentSucceededCopy({
      amountCents: 45000,
      currency: "UGX",
      orderNumber: "FP-ABC",
      failureMessage: null,
    });
    expect(ok.title).toBe("Payment succeeded");
    expect(ok.body).toContain("UGX 450.00");
    expect(ok.body).toContain("FP-ABC");
    expect(ok.title).not.toMatch(/received|refunded|secured|guaranteed/i);
    const bad = paymentFailedCopy({
      amountCents: 45000,
      currency: "UGX",
      orderNumber: null,
      failureMessage: "Card declined.",
    });
    expect(bad.title).toBe("Payment failed");
    expect(bad.body).toContain("Card declined.");
    expect(bad.title).not.toMatch(/refund|reversal/i);
  });
});

describe("toPublicTxEvent allowlist", () => {
  const row = () => ({
    id: "e1",
    recipientId: "u-secret",
    kind: "ORDER_CREATED",
    entityType: "order",
    entityId: "o1",
    eventKey: "order:o1:created",
    title: "New order received",
    body: "FP-ABC",
    read: false,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    internalNote: "never",
    webhookSecret: "whsec-x",
  });

  it("exposes exactly the read DTO", () => {
    expect(Object.keys(toPublicTxEvent(row())).sort()).toEqual(
      ["id", "kind", "title", "body", "entityType", "entityId", "read", "createdAt"].sort()
    );
  });

  it("never leaks recipient, key, or internals", () => {
    const text = JSON.stringify(toPublicTxEvent(row()));
    expect(text).not.toContain("u-secret");
    expect(text).not.toContain("order:o1:created");
    expect(text).not.toContain("whsec-x");
    expect(text).not.toContain("never");
  });

  it("serializes dates and coerces read", () => {
    expect(toPublicTxEvent(row()).createdAt).toBe("2026-01-01T00:00:00.000Z");
    expect(toPublicTxEvent({ ...row(), read: 1 }).read).toBe(true);
  });
});

describe("recordTransactionEvent guardrails", () => {
  const calls: any[] = [];
  const db = {
    transactionEvent: {
      create: async (args: any) => {
        calls.push(args);
        return { id: "e9", read: false, createdAt: new Date(), ...args.data };
      },
      findUnique: async () => ({ id: "e0", kind: "ORDER_CREATED" }),
    },
  };

  it("refuses to persist without a recipient or kind", async () => {
    await expect(
      recordTransactionEvent(db, {
        kind: "ORDER_CREATED",
        entityType: "order",
        entityId: "o1",
        recipientId: "",
        title: "x",
        body: null,
      })
    ).resolves.toBeNull();
    await expect(
      recordTransactionEvent(db, {
        kind: "NOPE" as any,
        entityType: "order",
        entityId: "o1",
        recipientId: "u1",
        title: "x",
        body: null,
      })
    ).resolves.toBeNull();
    expect(calls).toHaveLength(0);
  });

  it("converges redeliveries onto the canonical row (P2002 → findUnique)", async () => {
    const conflictDb = {
      transactionEvent: {
        create: async () => {
          const e: any = new Error("Unique constraint");
          e.code = "P2002";
          throw e;
        },
        findUnique: async (args: any) => ({ id: "e0", ...args.where }),
      },
    };
    const row: any = await recordTransactionEvent(conflictDb, {
      kind: "ORDER_CREATED",
      entityType: "order",
      entityId: "o1",
      recipientId: "u1",
      title: "New order received",
      body: null,
    });
    expect(row?.id).toBe("e0");
  });

  it("bounds title and body (no unbounded provider text stored)", async () => {
    const rows: any[] = [];
    const captureDb = {
      transactionEvent: {
        create: async (args: any) => {
          rows.push(args.data);
          return { id: "e1", ...args.data };
        },
        findUnique: async () => null,
      },
    };
    await recordTransactionEvent(captureDb, {
      kind: "PAYMENT_FAILED",
      entityType: "payment",
      entityId: "a1",
      recipientId: "u1",
      title: "x".repeat(500),
      body: "y".repeat(900),
    });
    expect(rows[0].title.length).toBeLessThanOrEqual(120);
    expect(rows[0].body.length).toBeLessThanOrEqual(300);
  });

  it("propagates non-conflict persistence failures (callers decide)", async () => {
    // recordTransactionEvent must never swallow real transaction
    // failures: callers log them while keeping their authoritative
    // response. Only unique-conflict redeliveries converge silently.
    const failingDb = {
      transactionEvent: {
        create: async () => {
          throw new Error("connection lost");
        },
        findUnique: async () => null,
      },
    };
    await expect(
      recordTransactionEvent(failingDb, {
        kind: "ORDER_CREATED",
        entityType: "order",
        entityId: "o1",
        recipientId: "u1",
        title: "New order received",
        body: null,
      })
    ).rejects.toThrow("connection lost");
  });
});

describe("parseListLimit (bounded reads)", () => {
  it("defaults garbage to the standard take", () => {
    expect(parseListLimit(undefined)).toBe(20);
    expect(parseListLimit(null)).toBe(20);
    expect(parseListLimit("")).toBe(20);
    expect(parseListLimit("abc")).toBe(20);
    expect(parseListLimit({})).toBe(20);
  });

  it("clamps to [1, 50] so histories stay bounded", () => {
    expect(parseListLimit("5")).toBe(5);
    expect(parseListLimit("20abc")).toBe(20);
    expect(parseListLimit("0")).toBe(1);
    expect(parseListLimit("-3")).toBe(1);
    expect(parseListLimit("51")).toBe(50);
    expect(parseListLimit("999999")).toBe(50);
    expect(parseListLimit(["7"])).toBe(7);
  });
});
