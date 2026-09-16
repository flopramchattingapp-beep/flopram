import {
  registerProvider,
  getProvider,
  getConfiguredProvider,
  isOrderPayable,
  sanitizeFailure,
  reconcileAttempt,
  isTerminalPaymentStatus,
  type PaymentProvider,
} from "../src/lib/payments";

const attempt = (over: any = {}) => ({
  status: "PENDING",
  providerReference: "tx-1",
  amountCents: 5000,
  currency: "USD",
  orderId: "o1",
  ...over,
});

const verification = (over: any = {}) => ({
  state: "SUCCEEDED" as const,
  providerReference: "tx-1",
  amountCents: 5000,
  currency: "USD",
  ...over,
});

const mockProvider = (over: Partial<PaymentProvider> = {}): PaymentProvider => ({
  key: "mock",
  createPayment: async () => ({ providerReference: "tx-1", state: "PENDING" as const }),
  verifyPayment: async () => verification(),
  verifyWebhookSignature: () => true,
  parseWebhookEvent: () => null,
  ...over,
});

describe("payment state machine", () => {
  it("succeeds only on full reference/amount/currency match", () => {
    expect(reconcileAttempt(attempt(), verification())).toEqual({ action: "succeed" });
  });

  it("fails closed on amount or currency mismatch", () => {
    expect(reconcileAttempt(attempt(), verification({ amountCents: 4999 }))).toEqual({
      action: "fail",
      failureCode: "amount_mismatch",
      failureMessage: "Provider amount did not match the order.",
    });
    expect(reconcileAttempt(attempt(), verification({ currency: "EUR" }))).toEqual({
      action: "fail",
      failureCode: "currency_mismatch",
      failureMessage: "Provider currency did not match the order.",
    });
  });

  it("never succeeds terminal, mismatched or incomplete verifications", () => {
    expect(reconcileAttempt(attempt({ status: "SUCCEEDED" }), verification()).action).toBe("ignore");
    expect(reconcileAttempt(attempt({ status: "FAILED" }), verification())).toEqual({
      action: "ignore",
      note: "terminal-replay",
    });
    expect(reconcileAttempt(attempt(), verification({ providerReference: "tx-other" }))).toEqual({
      action: "ignore",
      note: "reference-mismatch",
    });
    expect(
      reconcileAttempt(attempt(), { ...verification(), amountCents: null, currency: null }).action
    ).toBe("ignore");
  });

  it("maps provider failure/expiry/cancel conservatively", () => {
    expect(
      reconcileAttempt(attempt(), verification({ state: "FAILED", failureCode: "declined", failureMessage: "No funds" }))
    ).toEqual({ action: "fail", failureCode: "declined", failureMessage: "No funds" });
    expect(reconcileAttempt(attempt(), verification({ state: "EXPIRED" }))).toEqual({ action: "expire" });
    expect(reconcileAttempt(attempt(), verification({ state: "CANCELLED" }))).toEqual({
      action: "fail",
      failureCode: "cancelled",
      failureMessage: "Payment was cancelled.",
    });
    expect(reconcileAttempt(attempt(), verification({ state: "PENDING" }))).toEqual({
      action: "ignore",
      note: "still-pending",
    });
  });

  it("knows terminal states", () => {
    for (const s of ["SUCCEEDED", "FAILED", "CANCELLED", "EXPIRED"]) {
      expect(isTerminalPaymentStatus(s)).toBe(true);
    }
    expect(isTerminalPaymentStatus("PENDING")).toBe(false);
    expect(isTerminalPaymentStatus("INITIATED")).toBe(false);
  });
});

describe("isOrderPayable", () => {
  const base = { status: "PENDING", totalCents: 5000, currency: "USD" };
  it("allows live orders with positive totals", () => {
    expect(isOrderPayable(base)).toBe(true);
    expect(isOrderPayable({ ...base, status: "CONFIRMED" })).toBe(true);
  });

  it("blocks terminal, zero and currency-less orders", () => {
    expect(isOrderPayable({ ...base, status: "CANCELLED" })).toBe(false);
    expect(isOrderPayable({ ...base, status: "COMPLETED" })).toBe(false);
    expect(isOrderPayable({ ...base, status: "READY" })).toBe(false);
    expect(isOrderPayable({ ...base, totalCents: 0 })).toBe(false);
    expect(isOrderPayable({ ...base, currency: null })).toBe(false);
  });
});

describe("sanitizeFailure", () => {
  it("bounds untrusted provider text", () => {
    expect(sanitizeFailure("declined", "No funds")).toEqual({ failureCode: "declined", failureMessage: "No funds" });
    expect(sanitizeFailure(null, undefined)).toEqual({ failureCode: null, failureMessage: null });
    expect(sanitizeFailure("x".repeat(100), "y".repeat(500))?.failureCode?.length).toBe(64);
  });
});

describe("provider registry", () => {
  it("resolves registered adapters and fails closed otherwise", () => {
    registerProvider(mockProvider({ key: "test-mock-pay" }));
    expect(getProvider("test-mock-pay")?.key).toBe("test-mock-pay");
    expect(getProvider("nope")).toBeNull();
  });

  it("reports unconfigured payments honestly", () => {
    const prev = process.env.PAYMENTS_PROVIDER;
    delete process.env.PAYMENTS_PROVIDER;
    expect(getConfiguredProvider()).toEqual({ ok: false, error: "Payments are not enabled yet." });
    process.env.PAYMENTS_PROVIDER = "test-mock-pay";
    expect(getConfiguredProvider().ok).toBe(true);
    process.env.PAYMENTS_PROVIDER = "missing-adapter";
    expect(getConfiguredProvider().ok).toBe(false);
    if (prev === undefined) delete process.env.PAYMENTS_PROVIDER;
    else process.env.PAYMENTS_PROVIDER = prev;
  });

  it("mock adapters normalize both outcomes without touching money truth", async () => {
    const p = mockProvider();
    expect((await p.verifyPayment("tx-1")).state).toBe("SUCCEEDED");
    const failing = mockProvider({
      verifyPayment: async () => verification({ state: "FAILED", failureCode: "declined" }),
    });
    const v = await failing.verifyPayment("tx-1");
    expect(
      reconcileAttempt(attempt(), v)
    ).toEqual({ action: "fail", failureCode: "declined", failureMessage: null });
  });
});
