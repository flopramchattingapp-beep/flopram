import {
  CATALOG_LIMITS,
  validateCategoryInput,
  validateItemInput,
  requireOwnerProfile,
  findOwnedCategory,
  findOwnedItem,
  publishedItemsWhere,
  toPublicCategory,
  toPublicItem,
  isUniqueConflict,
} from "../src/lib/catalog";

describe("business catalog foundation", () => {
  describe("validateCategoryInput", () => {
    it("accepts a valid category and trims", () => {
      const res = validateCategoryInput({ name: "  Hair  ", description: " Cuts " });
      expect(res.ok).toBe(true);
      expect(res.value).toEqual({ name: "Hair", description: "Cuts" });
    });

    it("rejects missing/overlong names and drops unknown fields", () => {
      expect(validateCategoryInput({}).ok).toBe(false);
      expect(validateCategoryInput({ name: "   " }).ok).toBe(false);
      expect(validateCategoryInput({ name: "x".repeat(41) }).ok).toBe(false);
      const res = validateCategoryInput({ name: "Ok", ownerId: "victim", userId: "x" });
      expect(res.ok).toBe(true);
      expect(res.value).toEqual({ name: "Ok" });
    });

    it("supports explicit-null clearing and rejects bad positions", () => {
      expect(validateCategoryInput({ name: "Ok", description: null }).value).toEqual({
        name: "Ok",
        description: null,
      });
      expect(validateCategoryInput({ name: "Ok", position: -1 }).ok).toBe(false);
      expect(validateCategoryInput({ name: "Ok", position: 1.5 }).ok).toBe(false);
    });
  });

  describe("validateItemInput", () => {
    const base = { name: "Fade", kind: "PRODUCT" };

    it("accepts a full valid item and normalizes", () => {
      const res = validateItemInput({
        ...base,
        kind: "service",
        description: "  Cut  ",
        price: "25.5",
        currency: "usd",
        categoryId: "cat-1",
        isPublished: true,
      });
      expect(res.ok).toBe(true);
      expect(res.value).toEqual({
        name: "Fade",
        kind: "SERVICE",
        description: "Cut",
        categoryId: "cat-1",
        price: 25.5,
        currency: "USD",
        isPublished: true,
      });
    });

    it("rejects bad names, kinds, prices, currencies, categories", () => {
      expect(validateItemInput({}).ok).toBe(false);
      expect(validateItemInput({ name: "x".repeat(101) }).ok).toBe(false);
      expect(validateItemInput({ ...base, kind: "ORDER" }).ok).toBe(false);
      expect(validateItemInput({ ...base, price: -1 }).ok).toBe(false);
      expect(validateItemInput({ ...base, price: NaN }).ok).toBe(false);
      expect(validateItemInput({ ...base, price: Infinity }).ok).toBe(false);
      expect(validateItemInput({ ...base, price: CATALOG_LIMITS.maxPrice + 1 }).ok).toBe(false);
      expect(validateItemInput({ ...base, currency: "US" }).ok).toBe(false);
      expect(validateItemInput({ ...base, currency: "USDD" }).ok).toBe(false);
      expect(validateItemInput({ ...base, categoryId: "" }).ok).toBe(false);
      expect(validateItemInput({ ...base, categoryId: 42 }).ok).toBe(false);
      expect(validateItemInput({ ...base, isPublished: "yes" }).ok).toBe(false);
    });

    it("treats missing price as price-on-request and supports clearing", () => {
      expect(validateItemInput(base).value).toEqual({ name: "Fade", kind: "PRODUCT" });
      expect(validateItemInput({ ...base, price: null }).value?.price).toBeNull();
      expect(
        validateItemInput({ ...base, description: null, currency: null, imageUrl: null, categoryId: null }).value
      ).toEqual({ name: "Fade", kind: "PRODUCT", description: null, currency: null, imageUrl: null, categoryId: null });
    });

    it("accepts, clears, and rejects service durations for booking", () => {
      expect(validateItemInput({ ...base, durationMinutes: 45 }).value?.durationMinutes).toBe(45);
      expect(validateItemInput({ ...base, durationMinutes: "30" }).value?.durationMinutes).toBe(30);
      expect(validateItemInput({ ...base, durationMinutes: null }).value?.durationMinutes).toBeNull();
      expect(validateItemInput(base).value).not.toHaveProperty("durationMinutes");
      for (const bad of [0, -10, 1.5, 1441, "soon", NaN, {}]) {
        expect(validateItemInput({ ...base, durationMinutes: bad }).ok).toBe(false);
      }
    });

    it("drops unknown fields so ownership can never be smuggled", () => {
      const res = validateItemInput({
        ...base,
        ownerId: "victim",
        userId: "victim",
        verified: true,
        isAdmin: true,
      });
      expect(res.ok).toBe(true);
      expect(res.value).toEqual({ name: "Fade", kind: "PRODUCT" });
    });
  });

  describe("ownership boundary", () => {
    const db = (profile: unknown, row: unknown) => ({
      businessProfile: { findUnique: async () => profile },
      catalogCategory: { findFirst: async (args: any) => (args?.where?.ownerId === "owner-a" ? row : null) },
      catalogItem: { findFirst: async (args: any) => (args?.where?.ownerId === "owner-a" ? row : null) },
    });

    it("requires the caller's own profile", async () => {
      await expect(requireOwnerProfile(db({ id: "p" }, null) as any, "owner-a")).resolves.toBe(true);
      await expect(requireOwnerProfile(db(null, null) as any, "owner-a")).resolves.toBe(false);
    });

    it("returns null for foreign rows (flat 404, no oracle)", async () => {
      const row = { id: "c1" };
      await expect(findOwnedCategory(db(null, row) as any, "c1", "owner-a")).resolves.toBe(row);
      await expect(findOwnedCategory(db(null, row) as any, "c1", "owner-b")).resolves.toBeNull();
      await expect(findOwnedItem(db(null, row) as any, "c1", "owner-b")).resolves.toBeNull();
      await expect(findOwnedCategory(db(null, row) as any, "", "owner-a")).resolves.toBeNull();
    });

    it("detects unique conflicts for friendly 409s", () => {
      expect(isUniqueConflict({ code: "P2002" })).toBe(true);
      expect(isUniqueConflict(new Error("nope"))).toBe(false);
      expect(isUniqueConflict(null)).toBe(false);
    });
  });

  describe("public DTOs", () => {
    it("exposes exactly the public category keys", () => {
      expect(toPublicCategory({ id: "c", name: "Hair", description: null, ownerId: "x", position: 3 })).toEqual({
        id: "c",
        name: "Hair",
        description: null,
      });
    });

    it("exposes exactly the public item keys with nested category", () => {
      const out = toPublicItem({
        id: "i",
        kind: "SERVICE",
        name: "Fade",
        description: null,
        price: 25,
        currency: "USD",
        imageUrl: "/uploads/a.png",
        ownerId: "owner-a",
        isPublished: true,
        position: 0,
        category: { id: "c", name: "Hair", ownerId: "owner-a" },
        updatedAt: "2026-01-01",
      });
      expect(Object.keys(out).sort()).toEqual(
        ["id", "kind", "name", "description", "price", "currency", "durationMinutes", "bookable", "imageUrl", "category", "updatedAt"].sort()
      );
      expect(out.category).toEqual({ id: "c", name: "Hair" });
      expect("ownerId" in out).toBe(false);
      expect("isPublished" in out).toBe(false);
    });

    it("derives bookable only for published services with a duration", () => {
      const item = (over: any) =>
        toPublicItem({
          id: "i",
          kind: "SERVICE",
          name: "Fade",
          description: null,
          price: null,
          currency: null,
          durationMinutes: 45,
          imageUrl: null,
          category: null,
          updatedAt: "2026-01-01",
          ...over,
        });
      expect(item({}).bookable).toBe(true);
      expect(item({ durationMinutes: null }).bookable).toBe(false);
      expect(item({ kind: "PRODUCT" }).bookable).toBe(false);
    });

    it("nulls non-numeric prices and missing categories", () => {
      const out = toPublicItem({ id: "i", kind: "PRODUCT", name: "X", price: "free" } as any);
      expect(out.price).toBeNull();
      expect(out.category).toBeNull();
    });

    it("public reads are always published-scoped to one owner", () => {
      expect(publishedItemsWhere("owner-a")).toEqual({ ownerId: "owner-a", isPublished: true });
    });
  });
});
