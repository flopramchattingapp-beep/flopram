/**
 * Business foundation helpers (Stage 6).
 *
 * Pure functions only — no Prisma, no Express — so they are unit-testable
 * without a database. Route handlers in routes/launch.ts consume them.
 *
 * v1 domain: a Business is the public identity of exactly one User
 * (owner). There are no staff roles yet: OWNER == profile owner,
 * PUBLIC == every other authenticated user. Public endpoints must only
 * ever expose the PUBLIC_BUSINESS_KEYS allowlist below.
 */

/** Max lengths mirror the client form hints in BusinessSetup. */
export const BUSINESS_FIELD_LIMITS = {
  businessName: 80,
  category: 40,
  description: 500,
  hours: 120,
  timezone: 64,
  address: 200,
  website: 200,
} as const;

export interface BusinessProfileInput {
  businessName: string;
  category?: string;
  description?: string;
  hours?: string;
  timezone?: string | null;
  address?: string;
  website?: string;
}

const OPTIONAL_KEYS = [
  "category",
  "description",
  "hours",
  "address",
  "website",
] as const;

function cleanString(value: unknown, max: number): string | undefined | null {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (trimmed.length === 0) return undefined;
  if (trimmed.length > max) return null;
  return trimmed;
}

export interface BusinessProfileResult {
  ok: boolean;
  value?: BusinessProfileInput;
  error?: string;
}

/**
 * Validate + sanitize a PUT /business-profile body. Unknown fields
 * (verified, userId, …) are dropped structurally — they can never be
 * mass-assigned no matter what the caller sends.
 */
export function validateBusinessProfileInput(body: unknown): BusinessProfileResult {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Invalid business profile" };
  }
  const raw = body as Record<string, unknown>;
  if (typeof raw.businessName !== "string" || raw.businessName.trim().length === 0) {
    return { ok: false, error: "Business name is required" };
  }
  if (raw.businessName.trim().length > BUSINESS_FIELD_LIMITS.businessName) {
    return { ok: false, error: "Business name is too long" };
  }
  const name = cleanString(raw.businessName, BUSINESS_FIELD_LIMITS.businessName);
  if (typeof name !== "string") {
    return { ok: false, error: "Business name is required" };
  }
  const value: BusinessProfileInput = { businessName: name };
  const patch = value as unknown as Record<string, string>;
  for (const key of OPTIONAL_KEYS) {
    const cleaned = cleanString(raw[key], BUSINESS_FIELD_LIMITS[key]);
    if (cleaned === null) {
      return { ok: false, error: `${key} is too long` };
    }
    if (cleaned !== undefined) {
      patch[key] = cleaned;
    }
  }
  // Stage 13 — scheduling timezone. Optional IANA name (null clears to
  // UTC behavior); anything else that is not a known zone is rejected.
  if (raw.timezone !== undefined) {
    if (raw.timezone === null || (typeof raw.timezone === "string" && raw.timezone.trim() === "")) {
      value.timezone = null;
    } else if (typeof raw.timezone !== "string" || !normalizeTimezone(raw.timezone)) {
      return { ok: false, error: "Invalid timezone" };
    } else {
      value.timezone = normalizeTimezone(raw.timezone) as string;
    }
  }
  return { ok: true, value };
}

import { normalizeTimezone } from "./booking";

/** Minimal persistence surface the owner-write path needs (real
 *  PrismaClient satisfies this; tests pass a fake). userId always comes
 *  from the authenticated caller — never from the request body. */
export interface BusinessProfileStore {
  businessProfile: {
    upsert(args: {
      where: { userId: string };
      create: BusinessProfileInput & { userId: string };
      update: BusinessProfileInput;
    }): Promise<unknown>;
  };
}

/**
 * Owner-scoped write. The `userId` scope is bound here from the
 * authenticated identity; `value` cannot carry one (see validator).
 */
export function upsertBusinessProfile(
  db: BusinessProfileStore,
  userId: string,
  value: BusinessProfileInput
): Promise<unknown> {
  return db.businessProfile.upsert({
    where: { userId },
    create: { userId, ...value },
    update: { ...value },
  });
}

/** Prisma select for the public business subset (query shape only). */
export const BUSINESS_PUBLIC_SELECT = {
  userId: true,
  businessName: true,
  category: true,
  description: true,
  hours: true,
  timezone: true,
  address: true,
  website: true,
  updatedAt: true,
  user: { select: { username: true, avatar: true, isVerified: true } },
} as const;

/**
 * Resolve which business (if any) a conversation carries — Stage 8.
 * Only strict 1:1 DMs qualify, and only via the OTHER participant's real
 * profile row. Groups, self-chats and unknown owners yield null. There is
 * deliberately no businessId parameter: callers cannot attach someone
 * else's business identity to a conversation.
 */
export function selectBusinessForChat(args: {
  isGroup: boolean;
  memberUserIds: string[];
  myUserId: string;
  profilesByUserId: Record<string, any>;
}): any | null {
  if (args.isGroup) return null;
  const others = (args.memberUserIds || []).filter(
    (id) => typeof id === "string" && id.length > 0 && id !== args.myUserId
  );
  if (others.length !== 1) return null;
  return args.profilesByUserId[others[0]] ?? null;
}

/**
 * Exact public field set for business discovery + public profiles.
 * Anything not listed here (email, phone, tokens, internals) is private.
 */
export const PUBLIC_BUSINESS_KEYS = [
  "userId",
  "businessName",
  "category",
  "description",
  "hours",
  "timezone",
  "address",
  "website",
  "username",
  "avatar",
  "isVerified",
  "updatedAt",
] as const;

/** Strip a joined profile+owner row down to the public allowlist. */
export function toPublicBusiness(row: any): Record<string, unknown> {
  const owner = row?.user ?? row?.owner ?? {};
  const out: Record<string, unknown> = {
    userId: row?.userId,
    businessName: row?.businessName ?? null,
    category: row?.category ?? null,
    description: row?.description ?? null,
    hours: row?.hours ?? null,
    timezone: row?.timezone ?? null,
    address: row?.address ?? null,
    website: row?.website ?? null,
    username: owner?.username ?? null,
    avatar: owner?.avatar ?? null,
    isVerified: owner?.isVerified ?? false,
    updatedAt: row?.updatedAt ?? null,
  };
  for (const key of Object.keys(out)) {
    if (!(PUBLIC_BUSINESS_KEYS as readonly string[]).includes(key)) {
      delete out[key];
    }
  }
  return out;
}

export const BUSINESS_SEARCH_MIN_QUERY = 2;
export const BUSINESS_SEARCH_DEFAULT_LIMIT = 10;
export const BUSINESS_SEARCH_MAX_LIMIT = 20;

export interface BusinessSearchParams {
  ok: boolean;
  q: string;
  category: string;
  limit: number;
  error?: string;
}

/**
 * Normalize GET /businesses params. A bare listing is rejected: callers
 * must provide a ≥2-char query or a category so the endpoint cannot be
 * used to dump every business profile (enumeration guard).
 */
export function normalizeBusinessSearchParams(query: {
  q?: unknown;
  category?: unknown;
  limit?: unknown;
}): BusinessSearchParams {
  const q = typeof query.q === "string" ? query.q.trim().replace(/\s+/g, " ") : "";
  const category =
    typeof query.category === "string" ? query.category.trim().replace(/\s+/g, " ") : "";
  if (q.length > 0 && q.length < BUSINESS_SEARCH_MIN_QUERY) {
    return { ok: false, q, category, limit: BUSINESS_SEARCH_DEFAULT_LIMIT, error: "Search query must be at least 2 characters" };
  }
  if (q.length === 0 && category.length === 0) {
    return { ok: false, q, category, limit: BUSINESS_SEARCH_DEFAULT_LIMIT, error: "Provide a search query or category" };
  }
  let limit = BUSINESS_SEARCH_DEFAULT_LIMIT;
  if (query.limit !== undefined) {
    const n = typeof query.limit === "string" ? parseInt(query.limit, 10) : query.limit;
    if (typeof n !== "number" || !Number.isFinite(n)) {
      return { ok: false, q, category, limit, error: "Invalid limit" };
    }
    limit = Math.max(1, Math.min(BUSINESS_SEARCH_MAX_LIMIT, Math.floor(n)));
  }
  return { ok: true, q, category, limit };
}
