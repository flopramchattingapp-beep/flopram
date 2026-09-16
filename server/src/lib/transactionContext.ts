import { toPublicOrder } from "./order";
import { toPublicBooking } from "./booking";

/**
 * Transaction → chat context (Stage 15).
 *
 * Pure helpers + bounded selects. Context is a LIVE projection over the
 * existing Order/Booking domains: derived server-side per request from
 * the authoritative rows, never stored, never copied. A status change
 * is therefore visible the next time context is opened — there is no
 * stale duplicated state anywhere in the chat system.
 *
 * No schema change, no new tables, no new statuses, no payment fields.
 */

export type TransactionKind = "order" | "booking";

export interface TransactionContext {
  kind: TransactionKind;
  /** The domain's own public DTO (toPublicOrder / toPublicBooking). */
  item: Record<string, unknown>;
}

/** Bounded context read: parties included, nothing private. */
export const ORDER_CONTEXT_SELECT = {
  id: true,
  orderNumber: true,
  status: true,
  currency: true,
  subtotalCents: true,
  totalCents: true,
  customerNote: true,
  createdAt: true,
  updatedAt: true,
  customerId: true,
  businessOwnerId: true,
  customer: { select: { id: true, username: true, avatar: true } },
  businessOwner: {
    select: {
      id: true,
      username: true,
      avatar: true,
      isVerified: true,
      businessProfile: { select: { businessName: true } },
    },
  },
  items: {
    select: {
      id: true,
      itemName: true,
      itemKind: true,
      quantity: true,
      lineTotalCents: true,
    },
    orderBy: { createdAt: "asc" as const },
  },
} as const;

/** Bounded context read: parties included, nothing private. */
export const BOOKING_CONTEXT_SELECT = {
  id: true,
  bookingNumber: true,
  status: true,
  serviceName: true,
  catalogItemId: true,
  startAt: true,
  endAt: true,
  timezone: true,
  customerNote: true,
  businessNote: true,
  createdAt: true,
  updatedAt: true,
  customerId: true,
  businessOwnerId: true,
  customer: { select: { id: true, username: true, avatar: true } },
  businessOwner: {
    select: {
      id: true,
      username: true,
      avatar: true,
      isVerified: true,
      businessProfile: { select: { businessName: true } },
    },
  },
} as const;

export interface Counterparty {
  /** The other participant: who the caller will talk to. */
  otherUserId: string;
  /** The caller's side of this transaction. */
  role: "customer" | "business";
}

/**
 * Decide whether the caller may open chat context for a transaction,
 * and with whom. Pure: same inputs always give the same answer, so
 * routes stay thin. The caller must be EXACTLY one side — strangers,
 * third parties, and ambiguous rows get null (routes answer flat 404,
 * revealing nothing about the transaction's existence).
 */
export function resolveCounterparty(
  tx: { customerId?: unknown; businessOwnerId?: unknown } | null | undefined,
  callerId: unknown
): Counterparty | null {
  if (!tx || typeof callerId !== "string" || callerId.length === 0) return null;
  const { customerId, businessOwnerId } = tx;
  if (typeof customerId !== "string" || typeof businessOwnerId !== "string") return null;
  if (callerId === customerId && callerId !== businessOwnerId) {
    return { otherUserId: businessOwnerId, role: "customer" };
  }
  if (callerId === businessOwnerId && callerId !== customerId) {
    return { otherUserId: customerId, role: "business" };
  }
  return null;
}

/** Live order projection for chat context (status read at request time). */
export function toOrderContext(row: any): TransactionContext {
  return { kind: "order", item: toPublicOrder(row) };
}

/** Live booking projection for chat context (status read at request time). */
export function toBookingContext(row: any): TransactionContext {
  return { kind: "booking", item: toPublicBooking(row) };
}

/** Clean a transaction identifier from the request body (never trusted). */
export function cleanTransactionId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 64) return null;
  return trimmed;
}
