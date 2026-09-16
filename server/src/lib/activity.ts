import { canTransition as canTransitionOrder } from "./order";
import { canTransitionBooking } from "./booking";

/**
 * Operations-hub aggregation (Stage 14).
 *
 * Pure presentation helpers only — no Prisma, no Express. Orders remain
 * Orders and Bookings remain Bookings; this module only merges their
 * already-allowlisted public DTOs into one feed plus real counts.
 * Nothing here creates a combined database entity, and nothing here
 * decides availability, money, or status — the domains stay authoritative.
 */

export const ACTIVITY_LIMITS = {
  /** Bounded items per type per response (never an open-ended dump). */
  perTypeTake: 20,
} as const;

export type ActivityKind = "order" | "booking";

export interface ActivityFeedItem {
  kind: ActivityKind;
  /** Milliseconds since epoch used for the merged sort (not displayed). */
  sortKey: number;
  /** Customer-cancelable right now (matrix-derived, server re-checks). */
  cancelable: boolean;
  /** Legal next business statuses (matrix-derived, server re-checks). */
  businessNext: string[];
  /** The domain's own public DTO (toPublicOrder / toPublicBooking). */
  item: Record<string, unknown>;
}

function ms(value: unknown): number | null {
  if (value == null) return null;
  const t = value instanceof Date ? value.getTime() : new Date(value as string | number).getTime();
  return Number.isFinite(t) ? t : null;
}

function orderSortKey(order: Record<string, unknown>): number {
  return ms(order.updatedAt) ?? ms(order.createdAt) ?? 0;
}

function bookingSortKey(booking: Record<string, unknown>): number {
  return ms(booking.startAt) ?? ms(booking.createdAt) ?? 0;
}

/**
 * Merge bounded domain DTOs into one newest-first feed. Inputs must
 * already be ownership-scoped + allowlisted by the caller; this function
 * only interleaves, caps, and annotates with matrix-derived actions.
 */
export function mergeActivityFeed(
  orders: Record<string, unknown>[],
  bookings: Record<string, unknown>[],
  limit: number = ACTIVITY_LIMITS.perTypeTake * 2
): ActivityFeedItem[] {
  const items: ActivityFeedItem[] = [];
  for (const order of Array.isArray(orders) ? orders : []) {
    const status = String((order as Record<string, unknown>).status || "");
    items.push({
      kind: "order",
      sortKey: orderSortKey(order),
      cancelable: canTransitionOrder(status, "CANCELLED", "customer"),
      businessNext: nextBusinessStatuses("order", status),
      item: order,
    });
  }
  for (const booking of Array.isArray(bookings) ? bookings : []) {
    const status = String((booking as Record<string, unknown>).status || "");
    items.push({
      kind: "booking",
      sortKey: bookingSortKey(booking),
      cancelable: canTransitionBooking(status, "CANCELLED", "customer"),
      businessNext: nextBusinessStatuses("booking", status),
      item: booking,
    });
  }
  items.sort((a, b) => b.sortKey - a.sortKey);
  return items.slice(0, Math.max(0, limit));
}

const ORDER_BUSINESS_FLOW = ["CONFIRMED", "PROCESSING", "READY", "COMPLETED"] as const;
const BOOKING_BUSINESS_FLOW = ["CONFIRMED", "IN_PROGRESS", "COMPLETED"] as const;

/** Legal next business statuses for one item (empty when terminal). */
export function nextBusinessStatuses(kind: ActivityKind, status: string): string[] {
  const flow = kind === "order" ? ORDER_BUSINESS_FLOW : BOOKING_BUSINESS_FLOW;
  const out: string[] = [];
  const can = kind === "order" ? canTransitionOrder : canTransitionBooking;
  for (const to of [...flow, "CANCELLED", ...(kind === "booking" ? ["NO_SHOW"] : [])]) {
    if (can(status, to, "business")) out.push(to);
  }
  return out;
}

export interface ActivityCounts {
  /** Orders not in a terminal state. */
  activeOrders: number;
  /** Non-cancelled bookings starting now or later. */
  upcomingBookings: number;
  /** Awaiting-business items (PENDING orders + REQUESTED bookings). */
  awaitingBusiness: number;
}

/**
 * Real counts from COUNT queries (never inferred from the bounded
 * window). Inputs are raw database counts; outputs are sanitized.
 */
export function activityCounts(input: {
  activeOrders: unknown;
  upcomingBookings: unknown;
  pendingOrders: unknown;
  requestedBookings: unknown;
}): ActivityCounts {
  const clean = (n: unknown): number =>
    typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  const pending = clean(input.pendingOrders);
  const requested = clean(input.requestedBookings);
  return {
    activeOrders: clean(input.activeOrders),
    upcomingBookings: clean(input.upcomingBookings),
    awaitingBusiness: pending + requested,
  };
}
