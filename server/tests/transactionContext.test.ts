import {
  resolveCounterparty,
  toOrderContext,
  toBookingContext,
  cleanTransactionId,
} from "../src/lib/transactionContext";

const orderRow = (over: any = {}) => ({
  id: "o1",
  orderNumber: "FP-ABCDEFGH",
  status: "PROCESSING",
  currency: "USD",
  subtotalCents: 5000,
  totalCents: 5000,
  customerNote: "Call me",
  createdAt: "2026-02-01T10:00:00.000Z",
  updatedAt: "2026-02-02T10:00:00.000Z",
  customerId: "cust-1",
  businessOwnerId: "biz-1",
  customer: { id: "cust-1", username: "pat", avatar: null },
  businessOwner: {
    id: "biz-1",
    username: "ada",
    avatar: null,
    isVerified: true,
    businessProfile: { businessName: "Ada Salon" },
  },
  items: [],
  ...over,
});

const bookingRow = (over: any = {}) => ({
  id: "b1",
  bookingNumber: "BK-ABCDEFGH",
  status: "CONFIRMED",
  serviceName: "Fade",
  catalogItemId: "i1",
  startAt: "2026-03-01T10:00:00.000Z",
  endAt: "2026-03-01T11:00:00.000Z",
  timezone: "Africa/Kampala",
  customerNote: null,
  businessNote: "Chair 2",
  createdAt: "2026-02-01T00:00:00.000Z",
  updatedAt: "2026-02-01T00:00:00.000Z",
  customerId: "cust-1",
  businessOwnerId: "biz-1",
  customer: { id: "cust-1", username: "pat", avatar: null },
  businessOwner: {
    id: "biz-1",
    username: "ada",
    avatar: null,
    isVerified: true,
    businessProfile: { businessName: "Ada Salon" },
  },
  ...over,
});

describe("transaction chat context", () => {
  describe("resolveCounterparty", () => {
    it("resolves the business for the owning customer", () => {
      expect(resolveCounterparty(orderRow(), "cust-1")).toEqual({
        otherUserId: "biz-1",
        role: "customer",
      });
      expect(resolveCounterparty(bookingRow(), "cust-1")).toEqual({
        otherUserId: "biz-1",
        role: "customer",
      });
    });

    it("resolves the customer for the owning business", () => {
      expect(resolveCounterparty(orderRow(), "biz-1")).toEqual({
        otherUserId: "cust-1",
        role: "business",
      });
      expect(resolveCounterparty(bookingRow(), "biz-1")).toEqual({
        otherUserId: "cust-1",
        role: "business",
      });
    });

    it("rejects strangers, third parties, and malformed rows", () => {
      // Stranger to the transaction learns nothing (routes answer 404).
      expect(resolveCounterparty(orderRow(), "stranger")).toBeNull();
      expect(resolveCounterparty(bookingRow(), "other-biz")).toBeNull();
      // A customer cannot attach an unrelated order to another business:
      // resolution only ever yields THIS transaction's counterparty.
      expect(resolveCounterparty(orderRow({ customerId: "cust-9" }), "cust-1")).toBeNull();
      expect(resolveCounterparty(null, "cust-1")).toBeNull();
      expect(resolveCounterparty(orderRow(), "")).toBeNull();
      expect(resolveCounterparty(orderRow(), null)).toBeNull();
      expect(resolveCounterparty({ customerId: "cust-1" }, "cust-1")).toBeNull();
      // Self-dealing rows (same user both sides) resolve to nobody.
      expect(
        resolveCounterparty(orderRow({ customerId: "x", businessOwnerId: "x" }), "x")
      ).toBeNull();
    });
  });

  describe("cleanTransactionId", () => {
    it("accepts ids and rejects malformed input safely", () => {
      expect(cleanTransactionId("o1")).toBe("o1");
      expect(cleanTransactionId("  b1  ")).toBe("b1");
      expect(cleanTransactionId("")).toBeNull();
      expect(cleanTransactionId(null)).toBeNull();
      expect(cleanTransactionId(42)).toBeNull();
      expect(cleanTransactionId({})).toBeNull();
      expect(cleanTransactionId("x".repeat(65))).toBeNull();
    });
  });

  describe("context DTOs", () => {
    it("order context carries live status plus business identity", () => {
      const ctx = toOrderContext(orderRow());
      expect(ctx.kind).toBe("order");
      expect(ctx.item).toMatchObject({
        orderNumber: "FP-ABCDEFGH",
        status: "PROCESSING",
        totalCents: 5000,
      });
      expect((ctx.item as any).business).toMatchObject({ businessName: "Ada Salon" });
    });

    it("order context reflects the CURRENT status (no stored copy)", () => {
      expect((toOrderContext(orderRow({ status: "READY" })).item as any).status).toBe("READY");
      expect((toOrderContext(orderRow({ status: "COMPLETED" })).item as any).status).toBe("COMPLETED");
    });

    it("booking context carries live status, times, and timezone", () => {
      const ctx = toBookingContext(bookingRow());
      expect(ctx.kind).toBe("booking");
      expect(ctx.item).toMatchObject({
        bookingNumber: "BK-ABCDEFGH",
        status: "CONFIRMED",
        timezone: "Africa/Kampala",
      });
      expect((toBookingContext(bookingRow({ status: "CANCELLED" })).item as any).status).toBe(
        "CANCELLED"
      );
    });

    it("exposes only allowlisted fields (no emails, keys, or internals)", () => {
      const withSecrets = orderRow({
        customer: { id: "cust-1", username: "pat", avatar: null, email: "pat@x.com", phone: "1" },
        clientKey: "opaque",
      });
      const text = JSON.stringify(toOrderContext(withSecrets));
      expect(text).not.toContain("pat@x.com");
      expect(text).not.toContain("opaque");
      const btext = JSON.stringify(
        toBookingContext(
          bookingRow({ customer: { id: "cust-1", username: "pat", avatar: null, email: "pat@x.com" } })
        )
      );
      expect(btext).not.toContain("pat@x.com");
    });
  });
});
