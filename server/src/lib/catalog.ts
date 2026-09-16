/**
 * Business catalog foundation (Stage 9).
 *
 * Pure helpers only — no Prisma instance, no Express — unit-testable
 * without a database. Ownership rule: every catalog row belongs to the
 * authenticated caller via ownerId; route handlers bind ownerId from auth
 * and verify category/item rows belong to that same owner. Client-supplied
 * owner/business ids are never trusted.
 *
 * Deliberately absent: stock, orders, payments, reviews, rankings.
 */

export const CATALOG_LIMITS = {
  categoryName: 40,
  categoryDescription: 300,
  itemName: 100,
  itemDescription: 1000,
  imageUrl: 500,
  maxCategoriesPerOwner: 50,
  maxItemsPerOwner: 500,
  maxPrice: 999999999.99,
  publicItemsTake: 100,
  publicCategoriesTake: 50,
} as const;

export const CATALOG_KINDS = ["PRODUCT", "SERVICE"] as const;
export type CatalogKind = (typeof CATALOG_KINDS)[number];

export interface CategoryInput {
  name: string;
  description?: string;
  position?: number;
}

export interface ItemInput {
  name: string;
  kind: CatalogKind;
  description?: string;
  categoryId?: string | null;
  price?: number | null;
  currency?: string | null;
  /** Stage 13 — service duration in whole minutes (null clears). */
  durationMinutes?: number | null;
  imageUrl?: string | null;
  position?: number;
  isPublished?: boolean;
}

export interface FieldResult {
  ok: boolean;
  error?: string;
}

function cleanText(value: unknown, max: number): string | undefined | null {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (trimmed.length === 0) return undefined;
  if (trimmed.length > max) return null;
  return trimmed;
}

function cleanPosition(value: unknown): number | undefined | null {
  if (value === undefined || value === null) return undefined;
  const n = typeof value === "string" ? parseInt(value, 10) : value;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 1000000) return null;
  return n;
}

/** Validate + sanitize a category create/update body (unknown keys dropped). */
export function validateCategoryInput(body: unknown): {
  ok: boolean;
  value?: CategoryInput;
  error?: string;
} {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Invalid category" };
  }
  const raw = body as Record<string, unknown>;
  const name = cleanText(raw.name, CATALOG_LIMITS.categoryName);
  if (name === undefined || name === null) {
    return { ok: false, error: "Category name is required" };
  }
  const value: CategoryInput = { name };
  const description = cleanText(raw.description, CATALOG_LIMITS.categoryDescription);
  if (description === null) return { ok: false, error: "Category description is too long" };
  if (description !== undefined) value.description = description;
  // Explicit null clears the field (PATCH); absent keys are untouched.
  if (raw.description === null) (value as any).description = null;
  const position = cleanPosition(raw.position);
  if (position === null) return { ok: false, error: "Invalid position" };
  if (position !== undefined) value.position = position;
  return { ok: true, value };
}

function cleanPrice(value: unknown): number | null | undefined {
  // Returns: number (valid) | null (explicitly price-on-request) |
  // undefined (absent) — with invalid input signalled separately.
  if (value === undefined || value === null || value === "") return null;
  const n = typeof value === "string" ? Number(value.trim()) : value;
  return n as number | null | undefined;
}

/** Validate + sanitize an item create/update body (unknown keys dropped). */
export function validateItemInput(body: unknown): {
  ok: boolean;
  value?: ItemInput;
  error?: string;
} {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Invalid item" };
  }
  const raw = body as Record<string, unknown>;
  const name = cleanText(raw.name, CATALOG_LIMITS.itemName);
  if (name === undefined || name === null) {
    return { ok: false, error: "Item name is required" };
  }
  const kind = typeof raw.kind === "string" ? raw.kind.trim().toUpperCase() : "PRODUCT";
  if (!(CATALOG_KINDS as readonly string[]).includes(kind)) {
    return { ok: false, error: "Item kind must be PRODUCT or SERVICE" };
  }
  const value: ItemInput = { name, kind: kind as CatalogKind };
  const description = cleanText(raw.description, CATALOG_LIMITS.itemDescription);
  if (description === null) return { ok: false, error: "Item description is too long" };
  if (description !== undefined) value.description = description;

  if (raw.categoryId !== undefined && raw.categoryId !== null) {
    if (typeof raw.categoryId !== "string" || raw.categoryId.trim().length === 0) {
      return { ok: false, error: "Invalid category" };
    }
    value.categoryId = raw.categoryId.trim();
  }

  if (raw.price !== undefined) {
    if (raw.price === null || raw.price === "") {
      value.price = null;
    } else {
      const price = cleanPrice(raw.price);
      if (typeof price !== "number" || !Number.isFinite(price) || price < 0 || price > CATALOG_LIMITS.maxPrice) {
        return { ok: false, error: "Invalid price" };
      }
      value.price = Math.round(price * 100) / 100;
    }
  }
  if (raw.currency !== undefined && raw.currency !== null && String(raw.currency).trim() !== "") {
    if (typeof raw.currency !== "string") return { ok: false, error: "Invalid currency" };
    const code = raw.currency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) return { ok: false, error: "Currency must be a 3-letter code" };
    value.currency = code;
  }
  // Stage 13 — optional service duration. Products ignore it; a SERVICE
  // becomes bookable only when published AND this is set (see booking).
  if (raw.durationMinutes !== undefined) {
    const parsed = parseDurationMinutes(raw.durationMinutes);
    if (parsed.kind === "invalid") return { ok: false, error: "Invalid service duration" };
    if (parsed.kind === "null") value.durationMinutes = null;
    if (parsed.kind === "value") value.durationMinutes = parsed.minutes;
  }
  if (raw.imageUrl !== undefined && raw.imageUrl !== null && String(raw.imageUrl).trim() !== "") {
    if (typeof raw.imageUrl !== "string") return { ok: false, error: "Invalid image" };
    const url = raw.imageUrl.trim();
    if (url.length > CATALOG_LIMITS.imageUrl) return { ok: false, error: "Image reference is too long" };
    value.imageUrl = url;
  }
  // Explicit null clears a nullable field (PATCH); absent keys are untouched.
  for (const key of ["description", "currency", "imageUrl", "categoryId", "durationMinutes"] as const) {
    if ((raw as Record<string, unknown>)[key] === null) (value as any)[key] = null;
  }
  const position = cleanPosition(raw.position);
  if (position === null) return { ok: false, error: "Invalid position" };
  if (position !== undefined) value.position = position;
  if (raw.isPublished !== undefined) {
    if (typeof raw.isPublished !== "boolean") return { ok: false, error: "Invalid publish state" };
    value.isPublished = raw.isPublished;
  }
  return { ok: true, value };
}

/** Prisma unique-violation (e.g. duplicate category name per owner). */
export function isUniqueConflict(err: any): boolean {
  return !!err && (err.code === "P2002" || String(err.message || "").includes("Unique constraint"));
}

import { catalogPriceToCents, toCents } from "./money";
import { parseDurationMinutes } from "./booking";

/** Convert validated Float price input to canonical cents (or null). */
export function priceInputToCents(price: number | null | undefined): number | null | undefined {
  if (price === undefined) return undefined;
  if (price === null) return null;
  return toCents(price);
}

/** Minimal store surface for owner-scoped catalog persistence (fakes in tests). */
export interface CatalogStore {
  businessProfile: { findUnique(args: unknown): Promise<unknown | null> };
  catalogCategory: {
    count(args: unknown): Promise<number>;
    findMany(args: unknown): Promise<any[]>;
    findFirst(args: unknown): Promise<any | null>;
    create(args: unknown): Promise<any>;
    update(args: unknown): Promise<any>;
    delete(args: unknown): Promise<any>;
  };
  catalogItem: {
    count(args: unknown): Promise<number>;
    findMany(args: unknown): Promise<any[]>;
    findFirst(args: unknown): Promise<any | null>;
    create(args: unknown): Promise<any>;
    update(args: unknown): Promise<any>;
    delete(args: unknown): Promise<any>;
  };
}

/** Owner gate: catalog management requires the caller's own profile. */
export async function requireOwnerProfile(db: CatalogStore, userId: string): Promise<boolean> {
  const profile = await db.businessProfile.findUnique({ where: { userId } });
  return !!profile;
}

/** Owner-scoped single-row fetchers. Null covers missing AND foreign rows
 *  alike so callers return a flat 404 (no existence oracle). */
export function findOwnedCategory(db: CatalogStore, id: string, ownerId: string): Promise<any | null> {
  if (!id || !ownerId) return Promise.resolve(null);
  return db.catalogCategory.findFirst({ where: { id, ownerId } });
}

export function findOwnedItem(db: CatalogStore, id: string, ownerId: string): Promise<any | null> {
  if (!id || !ownerId) return Promise.resolve(null);
  return db.catalogItem.findFirst({ where: { id, ownerId } });
}

/** Where-clause for public item reads: published rows of one owner only. */
export function publishedItemsWhere(ownerId: string): object {
  return { ownerId, isPublished: true };
}

const PUBLIC_CATEGORY_KEYS = ["id", "name", "description"] as const;

/** Public category DTO — no owner internals. */
export function toPublicCategory(row: any): Record<string, unknown> {
  return {
    id: row?.id ?? null,
    name: row?.name ?? null,
    description: row?.description ?? null,
  };
}

const PUBLIC_ITEM_KEYS = [
  "id",
  "kind",
  "name",
  "description",
  "price",
  "currency",
  "durationMinutes",
  "bookable",
  "imageUrl",
  "category",
  "updatedAt",
] as const;

/** Public item DTO: allowlisted fields + nested {id,name} category only.
 *  `price` stays a major-unit number for existing clients, but is DERIVED
 *  from canonical priceCents (legacy Float rows convert once here).
 *  `bookable` is server-derived: SERVICE + published + duration set.
 *  Unpublished rows never reach this DTO (owner/public queries filter). */
export function toPublicItem(row: any): Record<string, unknown> {
  const cents = catalogPriceToCents(row || {});
  const duration =
    typeof row?.durationMinutes === "number" && Number.isInteger(row.durationMinutes)
      ? row.durationMinutes
      : null;
  const out: Record<string, unknown> = {
    id: row?.id ?? null,
    kind: row?.kind ?? "PRODUCT",
    name: row?.name ?? null,
    description: row?.description ?? null,
    price: cents == null ? null : cents / 100,
    currency: row?.currency ?? null,
    durationMinutes: duration,
    bookable: row?.kind === "SERVICE" && duration != null,
    imageUrl: row?.imageUrl ?? null,
    category: row?.category ? { id: row.category.id ?? null, name: row.category.name ?? null } : null,
    updatedAt: row?.updatedAt ?? null,
  };
  for (const key of Object.keys(out)) {
    if (!(PUBLIC_ITEM_KEYS as readonly string[]).includes(key)) delete out[key];
  }
  return out;
}
