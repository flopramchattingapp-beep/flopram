import {
  normalizeProviderKey,
  getConfiguredProvider,
  registerProvider,
  withProviderTimeout,
  PROVIDER_CALL_TIMEOUT_MS,
} from "../src/lib/payments";

/**
 * Provider boundary hardening (Stage 19). No provider is configured in
 * this repository, so these tests prove the fail-closed boundary and the
 * timeout mechanics — never a fabricated live payment.
 */

describe("normalizeProviderKey", () => {
  it("trims and lowercases adapter keys", () => {
    expect(normalizeProviderKey("Flutterwave")).toBe("flutterwave");
    expect(normalizeProviderKey("  mock  ")).toBe("mock");
    expect(normalizeProviderKey("")).toBe("");
  });

  it("never throws on non-strings", () => {
    expect(normalizeProviderKey(null)).toBe("");
    expect(normalizeProviderKey(undefined)).toBe("");
    expect(normalizeProviderKey(42)).toBe("");
  });
});

describe("getConfiguredProvider", () => {
  const prev = process.env.PAYMENTS_PROVIDER;

  afterEach(() => {
    if (prev === undefined) delete process.env.PAYMENTS_PROVIDER;
    else process.env.PAYMENTS_PROVIDER = prev;
  });

  it("fails closed when nothing is configured", () => {
    delete process.env.PAYMENTS_PROVIDER;
    expect(getConfiguredProvider()).toEqual({ ok: false, error: "Payments are not enabled yet." });
    process.env.PAYMENTS_PROVIDER = "   ";
    expect(getConfiguredProvider().ok).toBe(false);
  });

  it("resolves case-insensitively once an adapter registers", () => {
    registerProvider({
      key: "stage19-case",
      createPayment: async () => {
        throw new Error("not implemented");
      },
      verifyPayment: async () => {
        throw new Error("not implemented");
      },
      verifyWebhookSignature: () => false,
      parseWebhookEvent: () => null,
    });
    process.env.PAYMENTS_PROVIDER = "  Stage19-Case ";
    const res = getConfiguredProvider();
    expect(res.ok).toBe(true);
    expect(res.provider?.key).toBe("stage19-case");
  });

  it("reports unknown configured keys honestly", () => {
    process.env.PAYMENTS_PROVIDER = "no-such-provider-19";
    const res = getConfiguredProvider();
    expect(res.ok).toBe(false);
    expect(res.error).toContain("no-such-provider-19");
  });
});

describe("withProviderTimeout", () => {
  it("passes fast values through untouched", async () => {
    await expect(withProviderTimeout(Promise.resolve(42), 1000, "t")).resolves.toBe(42);
  });

  it("passes the original rejection through (never converts to success)", async () => {
    const err = new Error("provider declined");
    await expect(withProviderTimeout(Promise.reject(err), 1000, "t")).rejects.toBe(err);
  });

  it("rejects hung calls with a timeout error", async () => {
    const hung = new Promise(() => {});
    await expect(withProviderTimeout(hung, 20, "createPayment")).rejects.toThrow(
      "createPayment timed out after 20ms"
    );
  });

  it("a late success never wins after the timeout fired", async () => {
    let resolveLate!: (v: string) => void;
    const late = new Promise<string>((resolve) => {
      resolveLate = resolve;
    });
    const raced = withProviderTimeout(late, 20, "verifyPayment");
    const settled = raced.then(
      () => "resolved",
      (e: Error) => `rejected:${e.message}`
    );
    await new Promise((r) => setTimeout(r, 50));
    resolveLate("too-late-success");
    await expect(settled).resolves.toMatch(/^rejected:verifyPayment timed out/);
  });

  it("exposes the documented default bound", () => {
    expect(PROVIDER_CALL_TIMEOUT_MS).toBe(15_000);
  });
});
