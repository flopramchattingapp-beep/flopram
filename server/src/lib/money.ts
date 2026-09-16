/**
 * Canonical money domain (Stage 12).
 *
 * ONE representation for authoritative amounts: INTEGER MINOR UNITS
 * (cents). Rationale over Prisma Decimal: integers serialize through
 * JSON as plain numbers (Prisma Decimal serializes as strings, which
 * would fork every client contract), and integer arithmetic is exact.
 *
 * Rules enforced here, nowhere else:
 * - No floating-point arithmetic in authoritative calculations.
 * - Exactly one Float→cents conversion point (toCents), used for
 *   legacy catalog Float input and the one-time backfill path.
 * - Currencies are uppercase ISO-4217 codes or absent — never converted,
 *   never guessed. Mixed-currency totals are rejected, not blended.
 */

export const MONEY_LIMITS = {
  maxMajor: 999999999.99,
  maxCents: 99999999999,
  currencyLength: 3,
} as const;

/**
 * Single controlled Float→cents conversion. Throws on anything that is
 * not a sane monetary major value. All catalog Float input and legacy
 * reads funnel through here exactly once per value.
 */
export function toCents(major: unknown): number {
  if (typeof major !== "number" || !Number.isFinite(major) || major < 0 || major > MONEY_LIMITS.maxMajor) {
    throw new Error("Invalid price");
  }
  return Math.round(major * 100);
}

/** Display-only major value. Never feed the result back into persistence. */
export function fromCents(cents: number): number {
  if (!Number.isInteger(cents) || cents < 0) throw new Error("Invalid amount");
  return cents / 100;
}

/** Display line. Never implies a charge. */
export function formatCents(cents: number, currency: string | null): string {
  const amount = fromCents(cents).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return currency ? `${currency} ${amount}` : amount;
}

/** Exact integer addition over minor units. */
export function addCents(...values: number[]): number {
  let total = 0;
  for (const v of values) {
    if (!Number.isInteger(v) || v < 0) throw new Error("Invalid amount");
    total += v;
  }
  return total;
}

/** Exact integer line math: unit cents × quantity. */
export function mulCents(unitCents: number, quantity: number): number {
  if (!Number.isInteger(unitCents) || unitCents < 0) throw new Error("Invalid amount");
  if (!Number.isInteger(quantity) || quantity < 1) throw new Error("Invalid quantity");
  return unitCents * quantity;
}

/** Uppercase ISO-4217 code, or null when absent. Never throws. */
export function normalizeCurrency(code: unknown): string | null {
  if (code === undefined || code === null) return null;
  if (typeof code !== "string") return null;
  const trimmed = code.trim().toUpperCase();
  if (trimmed.length === 0) return null;
  return /^[A-Z]{3}$/.test(trimmed) ? trimmed : null;
}

/** Strict currency assertion for order/payment paths. */
export function assertCurrency(code: unknown): string {
  const normalized = normalizeCurrency(code);
  if (!normalized) throw new Error("Invalid currency");
  return normalized;
}

/**
 * Canonical catalog price read (transitional): stored minor units win;
 * legacy Float rows convert once here until the backfill + dual-write
 * converge every row. Returns null when the item has no price.
 */
export function catalogPriceToCents(row: { priceCents?: number | null; price?: number | null }): number | null {
  if (typeof row.priceCents === "number" && Number.isInteger(row.priceCents) && row.priceCents >= 0) {
    return row.priceCents;
  }
  if (typeof row.price === "number" && Number.isFinite(row.price) && row.price >= 0) {
    return toCents(row.price);
  }
  return null;
}
