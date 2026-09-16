import {
  ORDER_STATUSES,
  canTransition,
  generateOrderNumber,
  toCents,
  formatCents,
  snapshotLine,
  groupLinesForOrders,
  cleanCustomerNote,
  cleanClientKey,
  toPublicOrder,
} from "../src/lib/order";

describe("order foundation", () => {
  describe("canTransition", () => {
    it("walks the business lifecycle forward", () => {
      const flow: [string, string][] = [
        ["PENDING", "CONFIRMED"],
        ["CONFIRMED", "PROCESSING"],
        ["PROCESSING", "READY"],
        ["READY", "COMPLETED"],
      ];
      for (const [from, to] of flow) {
        expect(canTransition(from, to, "business")).toBe(true);
      }
    });

    it("lets the business cancel any live order, never reverse terminal ones", () => {
      for (const from of ["PENDING", "CONFIRMED", "PROCESSING", "READY"]) {
        expect(canTransition(from, "CANCELLED", "business")).toBe(true);
      }
      expect(canTransition("COMPLETED", "PENDING", "business")).toBe(false);
      expect(canTransition("CANCELLED", "PENDING", "business")).toBe(false);
      expect(canTransition("READY", "PROCESSING", "business")).toBe(false);
      expect(canTransition("PENDING", "COMPLETED", "business")).toBe(false);
    });

    it("lets customers cancel PENDING only", () => {
      expect(canTransition("PENDING", "CANCELLED", "customer")).toBe(true);
      expect(canTransition("CONFIRMED", "CANCELLED", "customer")).toBe(false);
      expect(canTransition("PENDING", "CONFIRMED", "customer")).toBe(false);
    });

    it("rejects unknown states", () => {
      expect(canTransition("PENDING", "PAID", "business")).toBe(false);
      expect(canTransition("PAID", "COMPLETED", "business")).toBe(false);
      expect(canTransition("", "PENDING", "business")).toBe(false);
    });

    it("covers every listed status in the matrix", () => {
      expect(ORDER_STATUSES).toEqual(
        expect.arrayContaining(["PENDING", "CONFIRMED", "PROCESSING", "READY", "COMPLETED", "CANCELLED"])
      );
    });
  });

  describe("generateOrderNumber", () => {
    it("is readable, prefixed and non-sequential", () => {
      const a = generateOrderNumber();
      const b = generateOrderNumber();
      expect(a).toMatch(/^FP-[0-9A-Z]{8}$/);
      expect(a).not.toBe(b);
      // No ambiguous Crockford characters.
      expect(a).not.toMatch(/[ILOU]/);
    });
  });

  describe("toCents / formatCents", () => {
    it("converts once, exactly", () => {
      expect(toCents(25)).toBe(2500);
      expect(toCents(19.99)).toBe(1999);
      expect(toCents(0)).toBe(0);
      expect(() => toCents(-1)).toThrow();
      expect(() => toCents(NaN)).toThrow();
      expect(() => toCents(Infinity)).toThrow();
      expect(() => toCents("25" as any)).toThrow();
    });

    it("formats display lines without implying charge", () => {
      expect(formatCents(5997, "USD")).toBe("USD 59.97");
      expect(formatCents(5997, null)).toBe("59.97");
    });
  });

  describe("snapshotLine", () => {
    it("freezes an immutable integer line", () => {
      expect(
        snapshotLine({
          catalogItemId: "i1",
          name: "Fade",
          kind: "SERVICE",
          description: "Cut",
          unitPriceCents: 1999,
          currency: "USD",
          quantity: 3,
          categoryName: "Hair",
        })
      ).toEqual({
        catalogItemId: "i1",
        itemName: "Fade",
        itemKind: "SERVICE",
        description: "Cut",
        unitPriceCents: 1999,
        currency: "USD",
        quantity: 3,
        lineTotalCents: 5997,
        categoryName: "Hair",
      });
    });

    it("rejects non-integer unit prices (no Float in this path)", () => {
      expect(() =>
        snapshotLine({
          catalogItemId: "i1",
          name: "Fade",
          kind: "SERVICE",
          description: null,
          unitPriceCents: 19.99,
          currency: "USD",
          quantity: 1,
          categoryName: null,
        })
      ).toThrow();
    });
  });

  const line = (over: any = {}) => ({
    lineId: "l1",
    quantity: 2,
    item: {
      id: "i1",
      kind: "PRODUCT",
      name: "Fade",
      description: null,
      price: 25,
      currency: "USD",
      category: { id: "c1", name: "Hair" },
      ownerId: "u-a",
      ...(over.item || {}),
    },
    ...over.line,
  });

  describe("groupLinesForOrders", () => {
    it("splits one cart into one order group per owner", () => {
      const groups = groupLinesForOrders([
        line(),
        line({
          line: { quantity: 1 },
          item: { id: "i2", kind: "SERVICE", name: "Shave", price: 10, currency: "USD", ownerId: "u-b" },
        }),
      ]);
      expect(groups).toHaveLength(2);
      expect(groups[0]).toMatchObject({ ownerId: "u-a", subtotalCents: 5000, currency: "USD" });
      expect(groups[0].cartLineIds).toEqual(["l1"]);
      expect(groups[1].subtotalCents).toBe(1000);
    });

    it("rejects missing, unpublished, unpriced and foreign-currency lines by name", () => {      expect(() => groupLinesForOrders([{ lineId: "l", quantity: 1, item: null } as any])).toThrow(
        /no longer available/
      );
      expect(() =>
        groupLinesForOrders([line({ item: { isPublished: false } })])
      ).toThrow(/"Fade" is no longer available/);
      expect(() => groupLinesForOrders([line({ item: { price: null } })])).toThrow(/no price/);
      expect(() => groupLinesForOrders([line({ item: { currency: "usd" } })])).toThrow(/currency/);
      expect(() =>
        groupLinesForOrders([
          line(),
          line({ lineId: "l2", quantity: 1, item: { id: "i2", price: 5, currency: "EUR", ownerId: "u-a" } }),
        ])
      ).toThrow(/Mixed currencies/);
    });

    it("prefers canonical minor units over the legacy Float mirror", () => {
      const groups = groupLinesForOrders([
        line({ item: { priceCents: 2000, price: 25 } }),
      ]);
      expect(groups[0].lines[0].unitPriceCents).toBe(2000);
      expect(groups[0].subtotalCents).toBe(4000);
    });
  });

  describe("cleanCustomerNote / cleanClientKey", () => {
    it("bounds and trims notes, drops non-text", () => {
      expect(cleanCustomerNote("  call  me ")).toBe("call me");
      expect(cleanCustomerNote("")).toBeNull();
      expect(cleanCustomerNote(null)).toBeNull();
      expect(cleanCustomerNote(42)).toBeNull();
      expect(cleanCustomerNote("x".repeat(600))?.length).toBe(500);
    });

    it("accepts opaque keys, rejects junk", () => {
      expect(cleanClientKey("550e8400-e29b-41d4-a716-446655440000")).toBe("550e8400-e29b-41d4-a716-446655440000");
      expect(cleanClientKey("")).toBeNull();
      expect(cleanClientKey(null)).toBeNull();
      expect(cleanClientKey("has space")).toBeNull();
      expect(cleanClientKey("x".repeat(65))).toBeNull();
    });
  });

  describe("toPublicOrder", () => {
    const row = (over: any = {}) => ({
      id: "o1",
      orderNumber: "FP-ABCDEFGH",
      status: "PENDING",
      currency: "USD",
      subtotalCents: 5000,
      totalCents: 5000,
      customerNote: null,
      createdAt: "2026-01-01",
      updatedAt: "2026-01-01",
      customer: { id: "c1", username: "pat", avatar: null, email: "pat@x.com", phone: "1" },
      businessOwner: {
        id: "u-a",
        username: "ada",
        avatar: null,
        isVerified: true,
        email: "ada@x.com",
        businessProfile: { businessName: "Ada Salon" },
      },
      items: [
        {
          id: "ol1",
          itemName: "Fade",
          itemKind: "SERVICE",
          description: null,
          unitPriceCents: 2500,
          currency: "USD",
          quantity: 2,
          lineTotalCents: 5000,
          categoryName: "Hair",
        },
      ],
      ...over,
    });

    it("exposes exactly the allowlist with snapshot history", () => {
      const out = toPublicOrder(row());
      expect(Object.keys(out).sort()).toEqual(
        ["id", "orderNumber", "status", "currency", "subtotalCents", "totalCents", "customerNote", "createdAt", "updatedAt", "business", "customer", "items", "itemCount", "payment"].sort()
      );
      expect(out.business).toEqual({
        userId: "u-a",
        businessName: "Ada Salon",
        username: "ada",
        avatar: null,
        isVerified: true,
      });
      expect(out.customer).toEqual({ id: "c1", username: "pat", avatar: null });
      expect(out.itemCount).toBe(2);
      expect(out.payment).toBeNull();
    });

    it("maps the latest payment attempt as a safe read-only indicator", () => {
      const out = toPublicOrder(
        row({
          paymentAttempts: [
            { status: "SUCCEEDED", updatedAt: "2026-01-03", completedAt: "2026-01-03", providerReference: "secret-ref" },
          ],
        })
      );
      expect(out.payment).toEqual({ status: "SUCCEEDED", updatedAt: "2026-01-03", completedAt: "2026-01-03" });
      expect(JSON.stringify(out)).not.toContain("secret-ref");
    });

    it("never leaks emails, phones or internals", () => {
      const text = JSON.stringify(toPublicOrder(row()));
      expect(text).not.toContain("pat@x.com");
      expect(text).not.toContain("ada@x.com");
    });
  });
});
