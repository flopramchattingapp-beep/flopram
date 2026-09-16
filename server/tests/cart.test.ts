import {
  CART_LIMITS,
  validateQuantity,
  mergeQuantity,
  lineTotal,
  buildCartDto,
  emptyCartDto,
  findOwnedCartItem,
} from "../src/lib/cart";

describe("cart foundation", () => {
  describe("validateQuantity", () => {
    it("accepts 1..99 integers", () => {
      expect(validateQuantity(1)).toEqual({ ok: true, value: 1 });
      expect(validateQuantity("3")).toEqual({ ok: true, value: 3 });
      expect(validateQuantity(CART_LIMITS.maxQuantity).ok).toBe(true);
    });

    it("rejects zero, negatives, decimals, NaN, Infinity, huge values", () => {
      for (const bad of [0, -1, 1.5, NaN, Infinity, 100, 1e12, "abc", "", null, undefined, {}, []]) {
        expect(validateQuantity(bad).ok).toBe(false);
      }
    });
  });

  describe("mergeQuantity", () => {
    it("starts new lines and increments existing ones", () => {
      expect(mergeQuantity(null, 2)).toBe(2);
      expect(mergeQuantity(2, 3)).toBe(5);
    });

    it("clamps at the maximum instead of growing unbounded", () => {
      expect(mergeQuantity(98, 5)).toBe(CART_LIMITS.maxQuantity);
      expect(mergeQuantity(99, 1)).toBe(CART_LIMITS.maxQuantity);
    });
  });

  describe("lineTotal (display-only rounding)", () => {
    it("rounds through integer cents", () => {
      expect(lineTotal(19.99, 3)).toBe(59.97);
      expect(lineTotal(10, 2)).toBe(20);
    });
  });

  const ownerA = { userId: "u-a", businessName: "Ada Salon", username: "ada", avatar: null, isVerified: false };
  const ownerB = { userId: "u-b", businessName: "Bob Cafe", username: "bob", avatar: null, isVerified: true };

  const line = (over: { id?: string; quantity?: number; item?: any } = {}) => ({
    id: over.id ?? "l1",
    quantity: over.quantity ?? 2,
    item: {
      id: "i1",
      kind: "PRODUCT",
      name: "Fade",
      price: 25,
      currency: "USD",
      imageUrl: null,
      isPublished: true,
      category: { id: "c1", name: "Hair" },
      owner: ownerA,
      ...(over.item || {}),
    },
  });

  describe("buildCartDto", () => {
    it("groups multi-business lines with per-group and cart subtotals", () => {
      const dto = buildCartDto("cart-1", [
        line(),
        line({ id: "l2", quantity: 1, item: { id: "i2", kind: "SERVICE", name: "Shave", price: 10, currency: "USD", imageUrl: null, isPublished: true, category: null, owner: ownerB } }),
      ]);
      expect(dto.id).toBe("cart-1");
      expect(dto.groups).toHaveLength(2);
      expect(dto.groups[0].owner.businessName).toBe("Ada Salon");
      expect(dto.groups[0].groupSubtotal).toBe(50);
      expect(dto.groups[1].owner.businessName).toBe("Bob Cafe");
      expect(dto.subtotal).toBe(60);
      expect(dto.itemCount).toBe(3);
      expect(dto.lineCount).toBe(2);
    });

    it("keeps unpublished lines flagged unavailable, out of totals", () => {
      const dto = buildCartDto("cart-1", [
        line({ id: "l1", quantity: 2, item: { ...(line().item as any), isPublished: false } }),
      ]);
      expect(dto.groups).toHaveLength(1);
      expect(dto.groups[0].lines[0].available).toBe(false);
      expect(dto.groups[0].lines[0].price).toBeNull();
      expect(dto.subtotal).toBe(0);
      expect(dto.itemCount).toBe(0);
      expect(dto.lineCount).toBe(1);
      expect(dto.groups[0].lines[0].name).toBe("Fade");
    });

    it("returns an empty shape without a cart row", () => {
      expect(emptyCartDto()).toEqual({ id: null, itemCount: 0, lineCount: 0, subtotal: 0, groups: [] });
    });
  });

  describe("findOwnedCartItem", () => {
    const db = (row: unknown) => ({ cartItem: { findFirst: async () => row } });

    it("returns the line for its owner", async () => {
      const row = { id: "l1" };
      await expect(findOwnedCartItem(db(row) as any, "l1", "u-a")).resolves.toBe(row);
    });

    it("returns null for foreign/missing lines and empty ids (flat 404)", async () => {
      await expect(findOwnedCartItem(db(null) as any, "l9", "u-a")).resolves.toBeNull();
      await expect(findOwnedCartItem(db({ id: "l1" }) as any, "", "u-a")).resolves.toBeNull();
      await expect(findOwnedCartItem(db({ id: "l1" }) as any, "l1", "")).resolves.toBeNull();
    });
  });
});
