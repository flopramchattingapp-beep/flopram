import {
  validateBusinessProfileInput,
  upsertBusinessProfile,
  toPublicBusiness,
  normalizeBusinessSearchParams,
  PUBLIC_BUSINESS_KEYS,
  BUSINESS_SEARCH_MAX_LIMIT,
} from "../src/lib/business";

describe("business foundation", () => {
  describe("validateBusinessProfileInput", () => {
    it("accepts a valid profile and trims whitespace", () => {
      const res = validateBusinessProfileInput({
        businessName: "  Ada Salon  ",
        category: " Beauty ",
        description: "Cuts and color.",
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value).toEqual({
          businessName: "Ada Salon",
          category: "Beauty",
          description: "Cuts and color.",
        });
      }
    });

    it("rejects a missing business name", () => {
      expect(validateBusinessProfileInput({}).ok).toBe(false);
      expect(validateBusinessProfileInput({ businessName: "   " }).ok).toBe(false);
      expect(validateBusinessProfileInput(null).ok).toBe(false);
    });

    it("rejects an overlong business name", () => {
      const res = validateBusinessProfileInput({ businessName: "x".repeat(81) });
      expect(res.ok).toBe(false);
    });

    it("rejects overlong optional fields", () => {
      expect(
        validateBusinessProfileInput({ businessName: "Ok", description: "x".repeat(501) }).ok
      ).toBe(false);
      expect(
        validateBusinessProfileInput({ businessName: "Ok", website: "x".repeat(201) }).ok
      ).toBe(false);
    });

    it("drops unknown fields so verified/userId can never be mass-assigned", () => {
      const res = validateBusinessProfileInput({
        businessName: "Ok",
        verified: true,
        userId: "someone-else",
        isAdmin: true,
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value).toEqual({ businessName: "Ok" });
        expect("verified" in res.value).toBe(false);
        expect("userId" in res.value).toBe(false);
      }
    });
  });

  describe("upsertBusinessProfile (ownership boundary)", () => {
    const fakeDb = (seen: any[]) => ({
      businessProfile: {
        upsert: (args: any) => {
          seen.push(args);
          return Promise.resolve({ id: "p1", ...args.create });
        },
      },
    });

    it("scopes the write to the authenticated caller, never the body", async () => {
      const seen: any[] = [];
      await upsertBusinessProfile(fakeDb(seen) as any, "owner-aaa", {
        businessName: "Ada Salon",
      });
      expect(seen).toHaveLength(1);
      expect(seen[0].where).toEqual({ userId: "owner-aaa" });
      expect(seen[0].create.userId).toBe("owner-aaa");
    });

    it("never writes userId/verified/tier through the update payload", async () => {
      const seen: any[] = [];
      // Even a hostile value object cannot smuggle ownership fields:
      // the type carries no such keys and update spreads value only.
      await upsertBusinessProfile(fakeDb(seen) as any, "owner-aaa", {
        businessName: "Ada Salon",
        category: "Beauty",
      });
      expect(seen[0].update).toEqual({ businessName: "Ada Salon", category: "Beauty" });
      expect("userId" in seen[0].update).toBe(false);
      expect("verified" in seen[0].update).toBe(false);
      expect("tier" in seen[0].update).toBe(false);
    });

    it("validator still rejects protected-field smuggling at the gate", () => {
      for (const body of [
        { businessName: "Ok", userId: "victim", verified: true },
        { businessName: "Ok", tier: "business", createdAt: "2026-01-01" },
      ]) {
        const res = validateBusinessProfileInput(body);
        expect(res.ok).toBe(true);
        if (res.ok) {
          expect(Object.keys(res.value!).sort()).toEqual(["businessName"]);
        }
      }
    });
  });

  describe("toPublicBusiness", () => {
    it("exposes exactly the public allowlist and strips private data", () => {
      const out = toPublicBusiness({
        userId: "u1",
        businessName: "Ada Salon",
        category: "Beauty",
        description: null,
        hours: null,
        address: "Main St",
        website: null,
        updatedAt: "2026-01-01",
        user: {
          username: "ada",
          avatar: null,
          isVerified: true,
          email: "ada@example.com",
          phone: "+1000",
          password: "secret",
        },
        tokenHash: "abc",
      });
      expect(Object.keys(out).sort()).toEqual([...PUBLIC_BUSINESS_KEYS].sort());
      expect(out.username).toBe("ada");
      expect(out.isVerified).toBe(true);
      expect("email" in out).toBe(false);
      expect("phone" in out).toBe(false);
      expect("password" in out).toBe(false);
      expect("tokenHash" in out).toBe(false);
    });
  });

  describe("normalizeBusinessSearchParams", () => {
    it("accepts a query of 2+ chars with default limit", () => {
      const res = normalizeBusinessSearchParams({ q: "sa" });
      expect(res).toEqual({ ok: true, q: "sa", category: "", limit: 10 });
    });

    it("rejects a 1-char query and a bare listing", () => {
      expect(normalizeBusinessSearchParams({ q: "s" }).ok).toBe(false);
      expect(normalizeBusinessSearchParams({}).ok).toBe(false);
    });

    it("accepts category-only search and clamps limit", () => {
      const res = normalizeBusinessSearchParams({ category: "Beauty", limit: "99" });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.category).toBe("Beauty");
        expect(res.limit).toBe(BUSINESS_SEARCH_MAX_LIMIT);
      }
    });
  });
});
