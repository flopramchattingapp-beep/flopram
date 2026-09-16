import {
  toCents,
  fromCents,
  formatCents,
  addCents,
  mulCents,
  normalizeCurrency,
  assertCurrency,
  catalogPriceToCents,
} from "../src/lib/money";

describe("canonical money (integer minor units)", () => {
  describe("toCents", () => {
    it("converts catalog Float prices exactly once", () => {
      expect(toCents(25)).toBe(2500);
      expect(toCents(19.99)).toBe(1999);
      expect(toCents(0.07)).toBe(7);
      expect(toCents(0)).toBe(0);
    });

    it("rejects anything that is not a sane price", () => {
      for (const bad of [-1, NaN, Infinity, "25", null, undefined, {}, 1000000000]) {
        expect(() => toCents(bad)).toThrow();
      }
    });
  });

  describe("integer arithmetic", () => {
    it("adds and multiplies without float drift", () => {
      expect(addCents(10, 20)).toBe(30);
      expect(mulCents(1999, 3)).toBe(5997);
      // The classic 0.1 + 0.2 case stays exact in cents.
      expect(addCents(toCents(0.1), toCents(0.2))).toBe(30);
      expect(() => addCents(10.5)).toThrow();
      expect(() => mulCents(100, 0)).toThrow();
    });

    it("formats display lines only", () => {
      expect(formatCents(5997, "USD")).toBe("USD 59.97");
      expect(fromCents(1999)).toBeCloseTo(19.99, 10);
    });
  });

  describe("normalizeCurrency / assertCurrency", () => {
    it("uppercases valid codes, nulls the rest without throwing", () => {
      expect(normalizeCurrency("usd")).toBe("USD");
      expect(normalizeCurrency(" UGX ")).toBe("UGX");
      expect(normalizeCurrency("US")).toBeNull();
      expect(normalizeCurrency("USDD")).toBeNull();
      expect(normalizeCurrency("")).toBeNull();
      expect(normalizeCurrency(null)).toBeNull();
      expect(normalizeCurrency(42)).toBeNull();
    });

    it("asserts strictly for order/payment paths", () => {
      expect(assertCurrency("eur")).toBe("EUR");
      expect(() => assertCurrency("xx")).toThrow();
      expect(() => assertCurrency(null)).toThrow();
    });
  });

  describe("catalogPriceToCents (transitional read)", () => {
    it("prefers stored minor units over the legacy mirror", () => {
      expect(catalogPriceToCents({ priceCents: 2000, price: 25 })).toBe(2000);
    });

    it("derives once from legacy Float rows", () => {
      expect(catalogPriceToCents({ priceCents: null, price: 19.99 })).toBe(1999);
    });

    it("is null when genuinely unpriced", () => {
      expect(catalogPriceToCents({ priceCents: null, price: null })).toBeNull();
      expect(catalogPriceToCents({})).toBeNull();
    });
  });
});
