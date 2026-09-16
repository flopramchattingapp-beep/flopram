import crypto from "crypto";

/**
 * Order & fulfillment foundation (Stage 11).
 *
 * Pure helpers only — no Prisma instance, no Express — unit-testable
 * without a database. Core rules:
 * - Money is INTEGER MINOR UNITS (cents) everywhere here. Catalog Float
 *   prices convert exactly once via toCents(); all downstream math is
 *   integer. No payment fields exist yet; totals are commercial record.
 * - Snapshots are authoritative history. Catalog edits, unpublishing or
 *   deletion never rewrite an order.
 * - One multi-business cart converts into one order PER BUSINESS OWNER.
 * - No client value (price, total, name, owner, quantity-at-order) is
 *   ever trusted; quantities come from the caller's own cart rows.
 */

export const ORDER_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "PROCESSING",
  "READY",
  "COMPLETED",
  "CANCELLED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_LIMITS = {
  noteMax: 500,
  clientKeyMax: 64,
  listTake: 50,
  linesTake: 500,
} as const;

/**
 * Allowed transitions. Forward flow for the business; cancellation from
 * PENDING/CONFIRMED/PROCESSING (business) but PENDING only (customer).
 * Terminal states never leave. The client is never authoritative.
 */
const BUSINESS_EDGES: Record<string, string[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PROCESSING", "CANCELLED"],
  PROCESSING: ["READY", "CANCELLED"],
  READY: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

export function canTransition(
  from: string,
  to: string,
  actor: "business" | "customer"
): boolean {
  if (!ORDER_STATUSES.includes(from as OrderStatus) || !ORDER_STATUSES.includes(to as OrderStatus)) {
    return false;
  }
  if (actor === "customer") {
    return from === "PENDING" && to === "CANCELLED";
  }
  return (BUSINESS_EDGES[from] || []).includes(to);
}

/** Human-friendly, non-sequential order reference, e.g. FP-8KQ2MZX9. */
const REF_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function generateOrderNumber(): string {
  const bytes = crypto.randomBytes(8);
  let ref = "";
  for (const b of bytes) ref += REF_ALPHABET[b % REF_ALPHABET.length];
  return `FP-${ref.slice(0, 8)}`;
}

import { toCents, formatCents, catalogPriceToCents } from "./money";

export { toCents, formatCents };

export interface SnapshotInput {
  catalogItemId: string;
  name: string;
  kind: string;
  description: string | null;
  /** Authoritative unit price in minor units — never a Float. */
  unitPriceCents: number;
  currency: string;
  quantity: number;
  categoryName: string | null;
}

export interface SnapshotLine {
  catalogItemId: string;
  itemName: string;
  itemKind: string;
  description: string | null;
  unitPriceCents: number;
  currency: string;
  quantity: number;
  lineTotalCents: number;
  categoryName: string | null;
}

/**
 * Build one immutable order line from server-resolved catalog values.
 * Input is already minor units, so line math stays integer throughout —
 * no floating point anywhere in this path.
 */
export function snapshotLine(input: SnapshotInput): SnapshotLine {
  if (!Number.isInteger(input.unitPriceCents) || input.unitPriceCents < 0) {
    throw new Error("Invalid price");
  }
  const unitPriceCents = input.unitPriceCents;
  return {
    catalogItemId: input.catalogItemId,
    itemName: input.name,
    itemKind: input.kind,
    description: input.description,
    unitPriceCents,
    currency: input.currency,
    quantity: input.quantity,
    lineTotalCents: unitPriceCents * input.quantity,
    categoryName: input.categoryName,
  };
}

export interface CartLineForOrder {
  lineId: string;
  quantity: number;
  item: {
    id: string;
    kind: string;
    name: string;
    description: string | null;
    price: number | null;
    /** Canonical cents when migrated; preferred over Float `price`. */
    priceCents?: number | null;
    currency: string | null;
    category: { id: string; name: string } | null;
    ownerId: string;
  } | null;
}

export interface OrderGroup {
  ownerId: string;
  lines: SnapshotLine[];
  cartLineIds: string[];
  subtotalCents: number;
  currency: string;
}

/**
 * Split validated cart lines into per-owner order groups. Throws honest
 * errors naming the problem (caller surfaces them, cart stays intact):
 * - missing/deleted rows, unpublished rows, unpriced rows, bad currency
 * - mixed currencies inside one owner's group (totals must stay exact)
 */
export function groupLinesForOrders(lines: CartLineForOrder[]): OrderGroup[] {
  const byOwner = new Map<string, SnapshotLine[]>();
  const lineIdsByOwner = new Map<string, string[]>();

  for (const line of lines) {
    const item = line.item;
    if (!item) throw new Error("An item in your cart is no longer available.");
    if ((item as any).isPublished === false) {
      throw new Error(`"${item.name}" is no longer available.`);
    }
    // Canonical cents win; legacy Float rows convert once here. Null
    // means genuinely unpriced (price-on-request) — not orderable.
    const unitPriceCents = catalogPriceToCents({ priceCents: item.priceCents, price: item.price });
    if (unitPriceCents == null) {
      throw new Error(`"${item.name}" has no price yet — ask the business.`);
    }
    if (!item.currency || !/^[A-Z]{3}$/.test(item.currency)) {
      throw new Error(`"${item.name}" has no valid currency yet.`);
    }
    const snap = snapshotLine({
      catalogItemId: item.id,
      name: item.name,
      kind: item.kind,
      description: item.description,
      unitPriceCents,
      currency: item.currency,
      quantity: line.quantity,
      categoryName: item.category?.name ?? null,
    });
    const list = byOwner.get(item.ownerId) || [];
    list.push(snap);
    byOwner.set(item.ownerId, list);
    const ids = lineIdsByOwner.get(item.ownerId) || [];
    ids.push(line.lineId);
    lineIdsByOwner.set(item.ownerId, ids);
  }

  const groups: OrderGroup[] = [];
  for (const [ownerId, snaps] of byOwner) {
    const currencies = new Set(snaps.map((s) => s.currency));
    if (currencies.size !== 1) {
      throw new Error("Mixed currencies in one business — ask the business first.");
    }
    const subtotalCents = snaps.reduce((n, s) => n + s.lineTotalCents, 0);
    groups.push({
      ownerId,
      lines: snaps,
      cartLineIds: lineIdsByOwner.get(ownerId) || [],
      subtotalCents,
      currency: snaps[0].currency,
    });
  }
  return groups;
}

/** Validate an optional customer note: plain text, bounded, trimmed. */
export function cleanCustomerNote(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (trimmed.length === 0) return null;
  return trimmed.slice(0, ORDER_LIMITS.noteMax);
}

/** Validate an optional idempotency key: opaque client uuid-ish token. */
export function cleanClientKey(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > ORDER_LIMITS.clientKeyMax) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(trimmed)) return null;
  return trimmed;
}

const PUBLIC_ORDER_KEYS = [
  "id",
  "orderNumber",
  "status",
  "currency",
  "subtotalCents",
  "totalCents",
  "customerNote",
  "createdAt",
  "updatedAt",
  "business",
  "customer",
  "items",
  "itemCount",
  "payment",
] as const;

/** Customer/business order DTO: allowlisted, snapshot-based, no internals. */
export function toPublicOrder(row: any): Record<string, unknown> {
  const items = Array.isArray(row?.items) ? row.items : [];
  const out: Record<string, unknown> = {
    id: row?.id ?? null,
    orderNumber: row?.orderNumber ?? null,
    status: row?.status ?? null,
    currency: row?.currency ?? null,
    subtotalCents: row?.subtotalCents ?? 0,
    totalCents: row?.totalCents ?? 0,
    customerNote: row?.customerNote ?? null,
    createdAt: row?.createdAt ?? null,
    updatedAt: row?.updatedAt ?? null,
    business: row?.businessOwner
      ? {
          userId: row.businessOwner.id ?? null,
          businessName: row.businessOwner.businessProfile?.businessName ?? null,
          username: row.businessOwner.username ?? null,
          avatar: row.businessOwner.avatar ?? null,
          isVerified: !!row.businessOwner.isVerified,
        }
      : null,
    customer: row?.customer
      ? {
          id: row.customer.id ?? null,
          username: row.customer.username ?? null,
          avatar: row.customer.avatar ?? null,
        }
      : null,
    items: items.map((l: any) => ({
      id: l?.id ?? null,
      name: l?.itemName ?? null,
      kind: l?.itemKind ?? null,
      description: l?.description ?? null,
      unitPriceCents: l?.unitPriceCents ?? 0,
      currency: l?.currency ?? null,
      quantity: l?.quantity ?? 0,
      lineTotalCents: l?.lineTotalCents ?? 0,
      categoryName: l?.categoryName ?? null,
    })),
    itemCount: items.reduce((n: number, l: any) => n + (l?.quantity || 0), 0),
    // Latest payment attempt state (safe subset) when the query includes
    // it — read-only derived indicator; fulfillment status stays separate.
    payment: Array.isArray(row?.paymentAttempts) && row.paymentAttempts[0]
      ? {
          status: row.paymentAttempts[0].status ?? null,
          updatedAt: row.paymentAttempts[0].updatedAt ?? null,
          completedAt: row.paymentAttempts[0].completedAt ?? null,
        }
      : null,
  };
  for (const key of Object.keys(out)) {
    if (!(PUBLIC_ORDER_KEYS as readonly string[]).includes(key)) delete out[key];
  }
  return out;
}
