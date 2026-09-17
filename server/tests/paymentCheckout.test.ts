import { safeAttempt } from "../src/routes/orderPayments";
import { isOrderPayable, evaluatePaymentCreation } from "../src/lib/payments";
import { cleanClientKey } from "../src/lib/order";

/**
 * Checkout integration contract (Stage 16). The payment domain itself is
 * frozen — these tests lock the exact properties Stage 16's customer
 * experience relies on, so any future drift fails loudly here first:
 * allowlisted DTOs, server-derived eligibility, and idempotency-key rules.
 */

const fullRow = () => ({
  id: "a1",
  orderId: "o1",
  amountCents: 45000,
  currency: "UGX",
  status: "PENDING",
  provider: "none",
  providerReference: "ref-1",
  failureCode: null,
  failureMessage: null,
  completedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  // Fields that must NEVER reach the client:
  idempotencyKey: "secret-key",
  webhookSecret: "whsec-x",
  apiKey: "sk_live_x",
  rawPayload: { card: "1234" },
  internalNote: "do not leak",
});

describe("payment checkout contract", () => {
  describe("safeAttempt allowlist", () => {
    it("exposes exactly the safe subset", () => {
      expect(Object.keys(safeAttempt(fullRow())!).sort()).toEqual(
        [
          "id",
          "orderId",
          "amountCents",
          "currency",
          "status",
          "provider",
          "providerReference",
          "failureCode",
          "failureMessage",
          "completedAt",
          "createdAt",
          "updatedAt",
        ].sort()
      );
    });

    it("never leaks keys, secrets, payloads, or internals", () => {
      const text = JSON.stringify(safeAttempt(fullRow()));
      expect(text).not.toContain("secret-key");
      expect(text).not.toContain("whsec-x");
      expect(text).not.toContain("sk_live_x");
      expect(text).not.toContain("1234");
      expect(text).not.toContain("do not leak");
    });

    it("nulls missing fields and null rows instead of crashing", () => {
      expect(safeAttempt(null)).toBeNull();
      expect(safeAttempt(undefined)).toBeNull();
      const partial = safeAttempt({ id: "a1", status: "SUCCEEDED" });
      expect(partial).toMatchObject({ id: "a1", status: "SUCCEEDED", amountCents: null });
    });
  });

  describe("checkout eligibility (server-derived)", () => {
    const live = { status: "PENDING", totalCents: 45000, currency: "UGX" };

    it("payable orders expose amount and currency from the order", () => {
      expect(isOrderPayable(live)).toBe(true);
      // Authoritative values travel with the attempt, never from client.
      const attempt = safeAttempt({ ...fullRow(), amountCents: live.totalCents, currency: live.currency });
      expect(attempt).toMatchObject({ amountCents: 45000, currency: "UGX" });
    });

    it("terminal, zero-total, and currency-less orders are not payable", () => {
      expect(isOrderPayable({ ...live, status: "COMPLETED" })).toBe(false);
      expect(isOrderPayable({ ...live, status: "CANCELLED" })).toBe(false);
      expect(isOrderPayable({ ...live, totalCents: 0 })).toBe(false);
      expect(isOrderPayable({ ...live, currency: null })).toBe(false);
    });

    it("documents that SUCCEEDED does not block the server gate (client must gate)", () => {
      // isOrderPayable is order-state only by Stage 12 design: a live
      // order with a SUCCEEDED attempt still reports payable. Stage 16's
      // client therefore hides the Pay action on SUCCEEDED and shows the
      // existing successful state instead of creating another attempt.
      expect(isOrderPayable(live)).toBe(true);
    });
  });

  describe("idempotency-key rules for payment creation", () => {    it("requires a client key (double-tap protection)", () => {
      expect(cleanClientKey("550e8400-e29b-41d4-a716-446655440000")).toBe(
        "550e8400-e29b-41d4-a716-446655440000"
      );
      // Missing/blank keys are rejected (server answers 400).
      expect(cleanClientKey(null)).toBeNull();
      expect(cleanClientKey("")).toBeNull();
      expect(cleanClientKey("has space")).toBeNull();
    });

    it("fresh keys per user tap isolate retries from replays", () => {
      const first = "550e8400-e29b-41d4-a716-446655440001";
      const retry = "550e8400-e29b-41d4-a716-446655440002";
      expect(cleanClientKey(first)).not.toBe(cleanClientKey(retry));
      expect(cleanClientKey(first)).toBe(first);
    });
  });

  describe("server duplicate guard (evaluatePaymentCreation)", () => {
    it("allows creation when no attempt exists", () => {
      expect(evaluatePaymentCreation(null, false)).toEqual({ allowed: true });
      expect(evaluatePaymentCreation(undefined, false)).toEqual({ allowed: true });
    });

    it("blocks a second payment after SUCCEEDED", () => {
      expect(evaluatePaymentCreation("SUCCEEDED", true)).toEqual({
        allowed: false,
        code: "already_paid",
        status: 409,
      });
      // Reference presence is irrelevant once settled.
      expect(evaluatePaymentCreation("SUCCEEDED", false)).toEqual({
        allowed: false,
        code: "already_paid",
        status: 409,
      });
    });

    it("blocks duplicates behind in-flight PENDING attempts", () => {
      expect(evaluatePaymentCreation("PENDING", true)).toEqual({
        allowed: false,
        code: "payment_in_progress",
        status: 409,
      });
      expect(evaluatePaymentCreation("PENDING", false)).toEqual({
        allowed: false,
        code: "payment_in_progress",
        status: 409,
      });
    });

    it("blocks INITIATED attempts that reached the provider", () => {
      expect(evaluatePaymentCreation("INITIATED", true)).toEqual({
        allowed: false,
        code: "payment_in_progress",
        status: 409,
      });
    });

    it("still allows retry after a creation-time failure (no reference)", () => {
      // INITIATED rows without a reference never reached the provider
      // (provider.createPayment threw before any reference existed), so a
      // fresh attempt must remain possible — otherwise 502-victims would
      // strand on an un-progressable row.
      expect(evaluatePaymentCreation("INITIATED", false)).toEqual({ allowed: true });
    });

    it("allows retry after FAILED/CANCELLED/EXPIRED per Stage 12", () => {
      expect(evaluatePaymentCreation("FAILED", true)).toEqual({ allowed: true });
      expect(evaluatePaymentCreation("FAILED", false)).toEqual({ allowed: true });
      expect(evaluatePaymentCreation("CANCELLED", true)).toEqual({ allowed: true });
      expect(evaluatePaymentCreation("EXPIRED", false)).toEqual({ allowed: true });
    });

    it("allows unknown statuses (only enumerated live states block)", () => {
      expect(evaluatePaymentCreation("WHATEVER", true)).toEqual({ allowed: true });
    });

    it("is deterministic across repeated evaluation", () => {
      const first = evaluatePaymentCreation("SUCCEEDED", true);
      expect(evaluatePaymentCreation("SUCCEEDED", true)).toEqual(first);
      const pending = evaluatePaymentCreation("PENDING", true);
      expect(evaluatePaymentCreation("PENDING", true)).toEqual(pending);
    });
  });
});
