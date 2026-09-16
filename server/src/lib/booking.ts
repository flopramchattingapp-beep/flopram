import crypto from "crypto";

/**
 * Booking & scheduling foundation (Stage 13).
 *
 * Pure helpers only — no Prisma instance, no Express — unit-testable
 * without a database. Core rules:
 * - Timestamps are UTC instants (Date). Business-local display is
 *   derived via Intl against the booking's snapshotted IANA timezone.
 * - Availability is derived server-side from structured BusinessHours
 *   rows; the client never declares a slot available.
 * - A booking is REQUESTED at creation; only the business confirms.
 * - No payment/order fields exist here; booking is its own domain.
 * - Money is untouched: services may carry catalog prices, but booking
 *   never charges, totals, or implies payment.
 */

export const BOOKING_STATUSES = [
  "REQUESTED",
  "CONFIRMED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const BOOKING_LIMITS = {
  noteMax: 500,
  cancelReasonMax: 280,
  listTake: 50,
  durationMin: 1,
  durationMax: 1440,
  horizonDays: 90,
  slotsPerDayMax: 48,
  timezoneMax: 64,
} as const;

/** Terminal states never leave. */
const TERMINAL = new Set(["COMPLETED", "CANCELLED", "NO_SHOW"]);

/**
 * A booking in one of these states holds its time range: concurrent
 * creation attempts must treat the range as taken. Terminal states
 * release the range.
 */
export const BOOKING_BLOCKING_STATUSES = ["REQUESTED", "CONFIRMED", "IN_PROGRESS"] as const;

export function isTerminalBookingStatus(status: string): boolean {
  return TERMINAL.has(status);
}

export function isBlockingBookingStatus(status: string): boolean {
  return (BOOKING_BLOCKING_STATUSES as readonly string[]).includes(status);
}

/**
 * Allowed transitions. Forward flow for the business; the customer may
 * only cancel their own REQUESTED booking. Terminal states never leave.
 * The client is never authoritative — routes re-check this.
 */
const BUSINESS_EDGES: Record<string, string[]> = {
  REQUESTED: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["IN_PROGRESS", "CANCELLED", "NO_SHOW"],
  IN_PROGRESS: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

export function canTransitionBooking(
  from: string,
  to: string,
  actor: "business" | "customer"
): boolean {
  if (
    !BOOKING_STATUSES.includes(from as BookingStatus) ||
    !BOOKING_STATUSES.includes(to as BookingStatus)
  ) {
    return false;
  }
  if (actor === "customer") {
    return from === "REQUESTED" && to === "CANCELLED";
  }
  return (BUSINESS_EDGES[from] || []).includes(to);
}

/** Human-friendly, non-sequential booking reference, e.g. BK-8KQ2MZX9. */
const REF_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function generateBookingNumber(): string {
  const bytes = crypto.randomBytes(8);
  let ref = "";
  for (const b of bytes) ref += REF_ALPHABET[b % REF_ALPHABET.length];
  return `BK-${ref.slice(0, 8)}`;
}

// ─── Timezone ───

const tzFormatterCache = new Map<string, Intl.DateTimeFormat>();
const wallFormatterCache = new Map<string, Intl.DateTimeFormat>();

function supportedTimeZones(): Set<string> {
  try {
    const values = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] })
      .supportedValuesOf?.("timeZone");
    if (Array.isArray(values)) return new Set(values);
  } catch {
    /* fall through */
  }
  return new Set(["UTC"]);
}

/**
 * Canonical IANA timezone name, or null when absent/invalid. Never
 * throws. Trims and matches against the runtime's IANA database, so
 * bogus zones ("Mars/Olympus", offsets like "+03:00") are rejected.
 */
export function normalizeTimezone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > BOOKING_LIMITS.timezoneMax) return null;
  if (trimmed === "UTC") return "UTC"; // valid everywhere, absent from supportedValuesOf
  try {
    // Throws RangeError for unknown zones.
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed });
  } catch {
    return null;
  }
  if (!supportedTimeZones().has(trimmed)) return null;
  return trimmed;
}

/** Effective zone for a business: its configured zone, else UTC. */
export function resolveBusinessTimezone(profileTimezone: unknown): string {
  return normalizeTimezone(profileTimezone) || "UTC";
}

// ─── UTC ⇄ business-local wall time (Intl-based, DST-safe) ───

export interface ZonedWallTime {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  /** 0 = Sunday … 6 = Saturday, resolved IN the zone. */
  dayOfWeek: number;
  hour: number; // 0-23
  minute: number; // 0-59
}

function wallFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = wallFormatterCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour12: false,
      weekday: "short",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    });
    wallFormatterCache.set(timeZone, f);
  }
  return f;
}

const WEEKDAY_TO_NUM: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

/** Business-local wall time of a UTC instant. Null only for bad input. */
export function zonedWallTime(date: Date, timeZone: string): ZonedWallTime | null {
  if (!(date instanceof Date) || isNaN(date.getTime())) return null;
  const zone = normalizeTimezone(timeZone) || "UTC";
  try {
    const parts = wallFormatter(zone).formatToParts(date);
    const get = (t: string): string => parts.find((p) => p.type === t)?.value || "";
    const dayOfWeek = WEEKDAY_TO_NUM[get("weekday")] ?? NaN;
    // hour12:false renders midnight as "24" in some runtimes.
    const hour = Number(get("hour")) % 24;
    const out = {
      year: Number(get("year")),
      month: Number(get("month")),
      day: Number(get("day")),
      dayOfWeek,
      hour,
      minute: Number(get("minute")),
    };
    if (!Number.isInteger(out.dayOfWeek) || out.dayOfWeek < 0 || out.dayOfWeek > 6) return null;
    if (![out.year, out.month, out.day, out.hour, out.minute].every((n) => Number.isFinite(n))) {
      return null;
    }
    return out;
  } catch {
    return null;
  }
}

function offsetFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = tzFormatterCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    tzFormatterCache.set(timeZone, f);
  }
  return f;
}

/** Zone offset in minutes (zone wall minus UTC) at the given instant. */
function zoneOffsetMinutes(instant: Date, timeZone: string): number {
  const parts = offsetFormatter(timeZone).formatToParts(instant);
  const get = (t: string): string => parts.find((p) => p.type === t)?.value || "0";
  const asUTC = Date.UTC(
    Number(get("year")),
    Number(get("month")) - 1,
    Number(get("day")),
    Number(get("hour")) % 24,
    Number(get("minute")),
    Number(get("second"))
  );
  return Math.round((asUTC - instant.getTime()) / 60000);
}

/**
 * Convert business-local wall time to a UTC instant. Returns null for
 * nonexistent wall times (spring-forward DST gap) — callers skip such
 * slots instead of inventing a time. Two-pass offset resolution keeps
 * fall-back ambiguity deterministic (first occurrence wins).
 */
export function zonedTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): Date | null {
  const zone = normalizeTimezone(timeZone) || "UTC";
  if (
    ![year, month, day, hour, minute].every((n) => Number.isInteger(n)) ||
    month < 1 || month > 12 ||
    day < 1 || day > 31 ||
    hour < 0 || hour > 23 ||
    minute < 0 || minute > 59
  ) {
    return null;
  }
  try {
    const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
    // Fixed-point iteration: guess wallAsUtc - offset(guess) until the
    // guess stops moving (offsets are piecewise-constant, so this
    // settles in ≤2 steps; the cap is only a safety bound).
    let guess = new Date(wallAsUtc);
    for (let i = 0; i < 3; i++) {
      const next = new Date(wallAsUtc - zoneOffsetMinutes(guess, zone) * 60000);
      if (next.getTime() === guess.getTime()) break;
      guess = next;
    }
    // Round-trip: a DST-gap wall time will not map back onto itself.
    const back = zonedWallTime(guess, zone);
    if (
      !back ||
      back.year !== year ||
      back.month !== month ||
      back.day !== day ||
      back.hour !== hour ||
      back.minute !== minute
    ) {
      return null;
    }
    return guess;
  } catch {
    return null;
  }
}

// ─── Booking window validation ───

/** Parse a client-supplied ISO timestamp into a valid Date, else null. */
export function parseBookingInstant(value: unknown): Date | null {
  if (typeof value !== "string" || value.trim().length === 0) return null;
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

export interface WindowResult {
  ok: boolean;
  startAt?: Date;
  endAt?: Date;
  error?: string;
}

/**
 * Validate a requested start against policy: real instant, strictly in
 * the future, sane service duration, and inside the booking horizon.
 * endAt is always derived here as start + duration — the client never
 * supplies it.
 */
export function validateBookingWindow(
  startAt: Date,
  durationMinutes: number,
  now: Date = new Date()
): WindowResult {
  if (!(startAt instanceof Date) || isNaN(startAt.getTime())) {
    return { ok: false, error: "Pick a valid date and time." };
  }
  if (
    !Number.isInteger(durationMinutes) ||
    durationMinutes < BOOKING_LIMITS.durationMin ||
    durationMinutes > BOOKING_LIMITS.durationMax
  ) {
    return { ok: false, error: "This service cannot be booked right now." };
  }
  if (startAt.getTime() <= now.getTime()) {
    return { ok: false, error: "Pick a future time." };
  }
  if (startAt.getTime() - now.getTime() > BOOKING_LIMITS.horizonDays * 24 * 60 * 60 * 1000) {
    return { ok: false, error: `Bookings open at most ${BOOKING_LIMITS.horizonDays} days ahead.` };
  }
  return { ok: true, startAt, endAt: new Date(startAt.getTime() + durationMinutes * 60000) };
}

// ─── Availability ───

export interface DayHours {
  dayOfWeek: number; // 0 = Sunday … 6 = Saturday
  openMinutes: number; // minutes since local midnight, [0, 1440]
  closeMinutes: number;
  isClosed: boolean;
}

/** Half-open range overlap on millisecond instants: [aStart,aEnd). */
export function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export interface HoursFit {
  ok: boolean;
  error?: string;
}

/**
 * Check a UTC window against one day's hours. Foundation policy: a
 * booking must start and end on the SAME business-local day inside
 * [open, close). Overnight ranges are rejected, not split.
 */
export function windowWithinHours(
  startAt: Date,
  endAt: Date,
  timeZone: string,
  hours: DayHours | null
): HoursFit {
  if (!hours || hours.isClosed) {
    return { ok: false, error: "This business is closed at the chosen time." };
  }
  const startWall = zonedWallTime(startAt, timeZone);
  const endWall = zonedWallTime(endAt, timeZone);
  if (!startWall || !endWall) return { ok: false, error: "Pick a valid date and time." };
  if (
    startWall.year !== endWall.year ||
    startWall.month !== endWall.month ||
    startWall.day !== endWall.day
  ) {
    return { ok: false, error: "Overnight bookings are not supported yet." };
  }
  if (startWall.dayOfWeek !== hours.dayOfWeek) {
    return { ok: false, error: "This business is closed at the chosen time." };
  }
  const startMin = startWall.hour * 60 + startWall.minute;
  const endMin = endWall.hour * 60 + endWall.minute;
  if (startMin < hours.openMinutes || endMin > hours.closeMinutes || endMin <= startMin) {
    return { ok: false, error: "The chosen time is outside business hours." };
  }
  return { ok: true };
}

export interface ExistingRange {
  startAt: Date | string | number;
  endAt: Date | string | number;
  status: string;
}

function rangeMs(v: Date | string | number): number | null {
  const t = v instanceof Date ? v.getTime() : new Date(v).getTime();
  return Number.isFinite(t) ? t : null;
}

/** True when the window collides with any blocking existing booking. */
export function hasConflict(startAt: Date, endAt: Date, existing: ExistingRange[]): boolean {
  const s = startAt.getTime();
  const e = endAt.getTime();
  for (const r of existing) {
    if (!isBlockingBookingStatus(r.status)) continue;
    const rs = rangeMs(r.startAt);
    const re = rangeMs(r.endAt);
    if (rs == null || re == null) continue;
    if (rangesOverlap(s, e, rs, re)) return true;
  }
  return false;
}

export interface SlotDayInput {
  /** Business-local calendar date, strict YYYY-MM-DD. */
  date: string;
  timeZone: string;
  durationMinutes: number;
  hours: DayHours | null;
  existing: ExistingRange[];
  now?: Date;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Server-derived available start times for one business-local date.
 * Candidates step by durationMinutes from open to close-duration;
 * past, conflicting, and DST-nonexistent starts are dropped (never
 * adjusted). Returned as UTC ISO strings — display converts with the
 * booking timezone the server also returns.
 */
export function computeDaySlots(input: SlotDayInput): { startAt: string; endAt: string }[] {
  const now = input.now || new Date();
  const m = DATE_RE.exec(typeof input.date === "string" ? input.date.trim() : "");
  if (!m) return [];
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const zone = normalizeTimezone(input.timeZone) || "UTC";
  const dur = input.durationMinutes;
  if (!Number.isInteger(dur) || dur < BOOKING_LIMITS.durationMin || dur > BOOKING_LIMITS.durationMax) {
    return [];
  }
  const hours = input.hours;
  if (!hours || hours.isClosed) return [];
  if (
    !Number.isInteger(hours.openMinutes) || !Number.isInteger(hours.closeMinutes) ||
    hours.openMinutes < 0 || hours.closeMinutes > 24 * 60 || hours.openMinutes >= hours.closeMinutes
  ) {
    return [];
  }
  const out: { startAt: string; endAt: string }[] = [];
  for (
    let startMin = hours.openMinutes;
    startMin + dur <= hours.closeMinutes && out.length < BOOKING_LIMITS.slotsPerDayMax;
    startMin += dur
  ) {
    const start = zonedTimeToUtc(
      year, month, day,
      Math.floor(startMin / 60), startMin % 60,
      zone
    );
    if (!start) continue; // DST gap — skip, never invent.
    if (start.getTime() <= now.getTime()) continue;
    const end = new Date(start.getTime() + dur * 60000);
    if (windowWithinHours(start, end, zone, hours).ok === false) continue;
    if (hasConflict(start, end, input.existing)) continue;
    out.push({ startAt: start.toISOString(), endAt: end.toISOString() });
  }
  return out;
}

// ─── Input validators ───

export function cleanBookingNote(value: unknown, max: number = BOOKING_LIMITS.noteMax): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (trimmed.length === 0) return null;
  return trimmed.slice(0, max);
}

export interface WeekHoursInput {
  dayOfWeek: number;
  openMinutes: number;
  closeMinutes: number;
  isClosed: boolean;
}

/**
 * Validate a full-week hours replacement: exactly 7 rows, one per
 * weekday 0–6, sane minute bounds, open < close unless closed.
 * Full-week replace keeps the stored schedule deterministic.
 */
export function validateWeekHoursInput(body: unknown): {
  ok: boolean;
  value?: WeekHoursInput[];
  error?: string;
} {
  const fail = (error: string) => ({ ok: false as const, error });
  const rows = (body as Record<string, unknown> | null)?.hours;
  if (!Array.isArray(rows) || rows.length !== 7) {
    return fail("Provide hours for all 7 days.");
  }
  const seen = new Set<number>();
  const value: WeekHoursInput[] = [];
  for (const r of rows) {
    if (!r || typeof r !== "object" || Array.isArray(r)) return fail("Invalid hours.");
    const o = r as Record<string, unknown>;
    const dayOfWeek = typeof o.dayOfWeek === "string" ? Number(o.dayOfWeek) : o.dayOfWeek;
    if (!Number.isInteger(dayOfWeek) || (dayOfWeek as number) < 0 || (dayOfWeek as number) > 6) {
      return fail("Days must be numbered 0 (Sunday) to 6 (Saturday).");
    }
    if (seen.has(dayOfWeek as number)) return fail("Each day may appear only once.");
    seen.add(dayOfWeek as number);
    const isClosed = o.isClosed === true;
    const open = typeof o.openMinutes === "string" ? Number(o.openMinutes) : o.openMinutes;
    const close = typeof o.closeMinutes === "string" ? Number(o.closeMinutes) : o.closeMinutes;
    if (!Number.isInteger(open) || !Number.isInteger(close)) return fail("Opening times must be whole minutes.");
    if ((open as number) < 0 || (open as number) > 1440 || (close as number) < 0 || (close as number) > 1440) {
      return fail("Opening times must be within the day.");
    }
    if (!isClosed && (open as number) >= (close as number)) {
      return fail("Opening time must be before closing time.");
    }
    value.push({
      dayOfWeek: dayOfWeek as number,
      openMinutes: open as number,
      closeMinutes: close as number,
      isClosed,
    });
  }
  value.sort((a, b) => a.dayOfWeek - b.dayOfWeek);
  return { ok: true, value };
}

/** Whole-minute service duration bounds check (validation only). */
export function isValidDurationMinutes(n: unknown): n is number {
  return (
    typeof n === "number" &&
    Number.isInteger(n) &&
    n >= BOOKING_LIMITS.durationMin &&
    n <= BOOKING_LIMITS.durationMax
  );
}

/**
 * Coerce a durationMinutes input: number (valid) | null (explicitly
 * cleared) | undefined (absent). Returns "invalid" distinctly so
 * callers can reject junk instead of silently ignoring it.
 */
export function parseDurationMinutes(
  value: unknown
): { kind: "absent" } | { kind: "null" } | { kind: "value"; minutes: number } | { kind: "invalid" } {
  if (value === undefined) return { kind: "absent" };
  if (value === null || value === "") return { kind: "null" };
  const n = typeof value === "string" ? Number(value.trim()) : value;
  if (!isValidDurationMinutes(n)) return { kind: "invalid" };
  return { kind: "value", minutes: n as number };
}

// ─── Public DTO ───

const PUBLIC_BOOKING_KEYS = [
  "id",
  "bookingNumber",
  "status",
  "serviceName",
  "catalogItemId",
  "startAt",
  "endAt",
  "timezone",
  "customerNote",
  "businessNote",
  "cancelReason",
  "createdAt",
  "updatedAt",
  "business",
  "customer",
] as const;

/** Customer/business booking DTO: allowlisted, no internals, no IDs-as-reference. */
export function toPublicBooking(row: any): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: row?.id ?? null,
    bookingNumber: row?.bookingNumber ?? null,
    status: row?.status ?? null,
    serviceName: row?.serviceName ?? null,
    catalogItemId: row?.catalogItemId ?? null,
    startAt: row?.startAt instanceof Date ? row.startAt.toISOString() : (row?.startAt ?? null),
    endAt: row?.endAt instanceof Date ? row.endAt.toISOString() : (row?.endAt ?? null),
    timezone: row?.timezone ?? "UTC",
    customerNote: row?.customerNote ?? null,
    businessNote: row?.businessNote ?? null,
    cancelReason: row?.cancelReason ?? null,
    createdAt: row?.createdAt instanceof Date ? row.createdAt.toISOString() : (row?.createdAt ?? null),
    updatedAt: row?.updatedAt instanceof Date ? row.updatedAt.toISOString() : (row?.updatedAt ?? null),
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
  };
  for (const key of Object.keys(out)) {
    if (!(PUBLIC_BOOKING_KEYS as readonly string[]).includes(key)) delete out[key];
  }
  return out;
}
