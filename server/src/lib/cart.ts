/**
 * Cart foundation (Stage 10).
 *
 * Pure helpers only — no Prisma instance, no Express — unit-testable
 * without a database. Policy: ONE cart per user, lines may span many
 * businesses (Option A). Groups are a read-time presentation concern;
 * nothing here implies a single future order across businesses.
 *
 * MONEY NOTE (Stage 9 Float inheritance): CatalogItem.price is a Float.
 * Display totals below round through integer cents, which is adequate
 * for display only. Before any payment stage, monetary representation
 * MUST move to integer minor units or Decimal — never accumulate raw
 * floats into anything chargeable.
 */

export const CART_LIMITS = {
  minQuantity: 1,
  maxQuantity: 99,
} as const;

/** Validate a requested quantity: positive integer within bounds. */
export function validateQuantity(value: unknown): { ok: boolean; value?: number; error?: string } {
  const n = typeof value === "string" ? Number(value.trim()) : value;
  if (typeof n !== "number" || !Number.isFinite(n) || !Number.isInteger(n)) {
    return { ok: false, error: "Quantity must be a whole number" };
  }
  if (n < CART_LIMITS.minQuantity || n > CART_LIMITS.maxQuantity) {
    return { ok: false, error: `Quantity must be between ${CART_LIMITS.minQuantity} and ${CART_LIMITS.maxQuantity}` };
  }
  return { ok: true, value: n };
}

/**
 * Merge rule: adding an existing line increments (clamped), otherwise the
 * request stands alone. Keeps exactly one row per (cart, item).
 */
export function mergeQuantity(existing: number | null, add: number): number {
  if (existing == null) return add;
  return Math.min(CART_LIMITS.maxQuantity, existing + add);
}

/** Display-only line total through integer cents (see MONEY NOTE). */
export function lineTotal(price: number, quantity: number): number {
  return Math.round(Math.round(price * 100) * quantity) / 100;
}

export interface CartLineInput {
  id: string;
  quantity: number;
  item: {
    id: string;
    kind: string;
    name: string;
    price: number | null;
    currency: string | null;
    imageUrl: string | null;
    isPublished: boolean;
    category: { id: string; name: string } | null;
    owner: {
      userId: string;
      businessName: string | null;
      username: string | null;
      avatar: string | null;
      isVerified: boolean;
    } | null;
  } | null;
}

export interface CartGroup {
  owner: {
    userId: string;
    businessName: string | null;
    username: string | null;
    avatar: string | null;
    isVerified: boolean;
  };
  lines: {
    id: string;
    catalogItemId: string;
    name: string;
    kind: string;
    quantity: number;
    price: number | null;
    currency: string | null;
    imageUrl: string | null;
    category: { id: string; name: string } | null;
    available: boolean;
  }[];
  /** Display-only group total over available lines (see MONEY NOTE). */
  groupSubtotal: number;
}

export interface CartDto {
  id: string | null;
  /** Sum of quantities across AVAILABLE lines only. */
  itemCount: number;
  lineCount: number;
  /** Display-only total across available lines (see MONEY NOTE). */
  subtotal: number;
  groups: CartGroup[];
}

/** Empty cart shape: idempotent GET on a cart-less user, no row created. */
export function emptyCartDto(): CartDto {
  return { id: null, itemCount: 0, lineCount: 0, subtotal: 0, groups: [] };
}

/**
 * Build the client DTO from joined rows. Lines whose item is missing or
 * unpublished are KEPT but flagged unavailable (never silently deleted);
 * they carry display identity but no price and leave totals/counts out.
 */
export function buildCartDto(cartId: string | null, lines: CartLineInput[]): CartDto {
  const groupsByOwner = new Map<string, CartGroup>();
  let itemCount = 0;
  let lineCount = 0;
  let subtotalCents = 0;

  for (const line of lines) {
    const item = line.item;
    const available = !!item && item.isPublished === true;
    const owner = item?.owner;
    const key = owner ? owner.userId : "__unknown";
    let group = groupsByOwner.get(key);
    if (!group) {
      group = {
        owner: owner
          ? {
              userId: owner.userId,
              businessName: owner.businessName,
              username: owner.username,
              avatar: owner.avatar,
              isVerified: owner.isVerified,
            }
          : { userId: key, businessName: null, username: null, avatar: null, isVerified: false },
        lines: [],
        groupSubtotal: 0,
      };
      groupsByOwner.set(key, group);
    }
    group.lines.push({
      id: line.id,
      catalogItemId: item ? (item as any).id ?? "" : "",
      name: item?.name ?? "Unavailable item",
      kind: item?.kind ?? "PRODUCT",
      quantity: line.quantity,
      price: available && typeof item?.price === "number" ? item.price : null,
      currency: available ? item?.currency ?? null : null,
      imageUrl: item?.imageUrl ?? null,
      category: item?.category ?? null,
      available,
    });
    lineCount += 1;
    if (available && typeof item?.price === "number") {
      itemCount += line.quantity;
      const lineCents = Math.round(item.price * 100) * line.quantity;
      subtotalCents += lineCents;
      group.groupSubtotal = Math.round((group.groupSubtotal * 100 + lineCents)) / 100;
    }
  }

  return {
    id: cartId,
    itemCount,
    lineCount,
    subtotal: Math.round(subtotalCents) / 100,
    groups: [...groupsByOwner.values()],
  };
}

/** Minimal store surface for cart persistence (fakes in tests). */
export interface CartStore {
  cart: {
    findUnique(args: unknown): Promise<any | null>;
    create(args: unknown): Promise<any>;
  };
  cartItem: {
    findFirst(args: unknown): Promise<any | null>;
    findMany(args: unknown): Promise<any[]>;
    create(args: unknown): Promise<any>;
    update(args: unknown): Promise<any>;
    delete(args: unknown): Promise<any>;
    deleteMany(args: unknown): Promise<any>;
  };
}

/** Owner-scoped line fetch. Null covers foreign AND missing rows (flat 404). */
export function findOwnedCartItem(db: CartStore, lineId: string, userId: string): Promise<any | null> {
  if (!lineId || !userId) return Promise.resolve(null);
  return db.cartItem.findFirst({ where: { id: lineId, cart: { userId } } });
}
