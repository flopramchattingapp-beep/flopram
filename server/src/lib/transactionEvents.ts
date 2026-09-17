import { formatCents } from "./money";
import { emitToUser } from "../sockets";
import { sendPushNotification } from "../routes/push";

/**
 * Transaction events — derived delivery/read model (Stage 18).
 *
 * NEVER authoritative: Order/Booking/PaymentAttempt own their state. A
 * missing or failed event row must never alter a transaction, so every
 * call site emits best-effort AFTER its authoritative write commits and
 * swallows delivery failures (logged, never thrown into responses).
 *
 * Identity is deterministic: the same transition always yields the same
 * eventKey, and eventKey is unique in the database — retries, refreshes,
 * double taps, reconnects and webhook redeliveries converge on one row.
 * Recipients are always server-derived from transaction ownership; the
 * client can never choose who is notified.
 */

export const TX_EVENT_KINDS = [
  "ORDER_CREATED",
  "ORDER_STATUS_CHANGED",
  "BOOKING_CREATED",
  "BOOKING_STATUS_CHANGED",
  "PAYMENT_SUCCEEDED",
  "PAYMENT_FAILED",
] as const;
export type TxEventKind = (typeof TX_EVENT_KINDS)[number];

export const TX_ENTITY_TYPES = ["order", "booking", "payment"] as const;
export type TxEntityType = (typeof TX_ENTITY_TYPES)[number];

export const TX_EVENT_LIMITS = {
  titleMax: 120,
  bodyMax: 300,
  listTake: 20,
  listMax: 50,
} as const;

/**
 * Bounded list take for notification reads (Stage 20). Garbage in →
 * default out; values clamp to [1, listMax]. Pure, so the bound itself
 * is unit-testable and no caller can fetch an unbounded history.
 */
export function parseListLimit(value: unknown): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = typeof raw === "string" ? parseInt(raw, 10) : NaN;
  if (!Number.isFinite(parsed)) return TX_EVENT_LIMITS.listTake;
  return Math.max(1, Math.min(TX_EVENT_LIMITS.listMax, Math.floor(parsed as number)));
}

/** "CONFIRMED" → "Confirmed", "NO_SHOW" → "No show". Never throws. */
export function humanizeStatus(status: unknown): string {
  if (typeof status !== "string" || status.trim().length === 0) return "updated";
  return status
    .trim()
    .toLowerCase()
    .replace(/_+/g, " ")
    .replace(/^\w/, (c) => c.toUpperCase());
}

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const t = value.trim().replace(/\s+/g, " ");
  if (!t) return null;
  return t.slice(0, max);
}

/** Deterministic identity — no timestamps, no randomness. */
export function orderCreatedKey(orderId: string): string {
  return `order:${orderId}:created`;
}

/** Forward-only lifecycles make (order, target status) unique. */
export function orderStatusKey(orderId: string, toStatus: string): string {
  return `order:${orderId}:status:${String(toStatus).toUpperCase()}`;
}

/** Deterministic identity — no timestamps, no randomness. */
export function bookingCreatedKey(bookingId: string): string {
  return `booking:${bookingId}:created`;
}

/** Forward-only lifecycles make (booking, target status) unique. */
export function bookingStatusKey(bookingId: string, toStatus: string): string {
  return `booking:${bookingId}:status:${String(toStatus).toUpperCase()}`;
}

/** One terminal outcome per attempt — reconcile never moves terminal rows. */
export function paymentOutcomeKey(attemptId: string, outcome: "succeeded" | "failed"): string {
  return `payment:${attemptId}:${outcome}`;
}

export interface OrderEventInput {
  orderNumber: string;
  status: string;
  totalCents: number;
  currency: string | null;
  itemCount: number;
  businessName: string | null;
  customerName: string | null;
}

export function orderCreatedCopy(o: OrderEventInput): { title: string; body: string | null } {
  const items = o.itemCount === 1 ? "1 item" : `${o.itemCount} items`;
  return {
    title: "New order received",
    body: `${o.orderNumber} · ${items} · ${formatCents(o.totalCents, o.currency)}${o.customerName ? ` · ${o.customerName}` : ""}`,
  };
}

export function orderStatusCopy(o: OrderEventInput): { title: string; body: string | null } {
  return {
    title: `Order ${o.orderNumber} ${humanizeStatus(o.status).toLowerCase()}`,
    body: [o.businessName, formatCents(o.totalCents, o.currency)].filter(Boolean).join(" · ") || null,
  };
}

export interface BookingEventInput {
  bookingNumber: string;
  status: string;
  serviceName: string;
  startAt: Date | string;
  timezone: string;
  businessName: string | null;
  customerName: string | null;
}

function bookingWhen(startAt: Date | string, timezone: string): string {
  const t = startAt instanceof Date ? startAt.getTime() : new Date(startAt).getTime();
  if (!Number.isFinite(t)) return timezone || "UTC";
  return `${new Date(t).toISOString()} (${timezone || "UTC"})`;
}

export function bookingCreatedCopy(b: BookingEventInput): { title: string; body: string | null } {
  return {
    title: "New booking request",
    body: `${b.serviceName} · ${bookingWhen(b.startAt, b.timezone)}${b.customerName ? ` · ${b.customerName}` : ""}`,
  };
}

export function bookingStatusCopy(b: BookingEventInput): { title: string; body: string | null } {
  return {
    title: `Booking ${b.bookingNumber} ${humanizeStatus(b.status).toLowerCase()}`,
    body: `${bookingWhen(b.startAt, b.timezone)}${b.businessName ? ` · ${b.businessName}` : ""}`,
  };
}

export interface PaymentEventInput {
  amountCents: number;
  currency: string | null;
  orderNumber: string | null;
  failureMessage: string | null;
}

export function paymentSucceededCopy(p: PaymentEventInput): { title: string; body: string | null } {
  return {
    title: "Payment succeeded",
    body: `${formatCents(p.amountCents, p.currency)}${p.orderNumber ? ` · Order ${p.orderNumber}` : ""}`,
  };
}

export function paymentFailedCopy(p: PaymentEventInput): { title: string; body: string | null } {
  const reason = cleanText(p.failureMessage, 140);
  return {
    title: "Payment failed",
    body: `${formatCents(p.amountCents, p.currency)}${reason ? ` · ${reason}` : ""}`,
  };
}

const PUBLIC_TX_EVENT_KEYS = [
  "id",
  "kind",
  "title",
  "body",
  "entityType",
  "entityId",
  "read",
  "createdAt",
] as const;

/** Allowlisted DTO — never recipientId, eventKey, or internals. */
export function toPublicTxEvent(row: any): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: row?.id ?? null,
    kind: row?.kind ?? null,
    title: row?.title ?? null,
    body: row?.body ?? null,
    entityType: row?.entityType ?? null,
    entityId: row?.entityId ?? null,
    read: !!row?.read,
    createdAt: row?.createdAt instanceof Date ? row.createdAt.toISOString() : (row?.createdAt ?? null),
  };
  for (const key of Object.keys(out)) {
    if (!(PUBLIC_TX_EVENT_KEYS as readonly string[]).includes(key)) delete out[key];
  }
  return out;
}

export interface RecordTxEventInput {
  kind: TxEventKind;
  entityType: TxEntityType;
  /** Detail-navigation target (order/booking id). */
  entityId: string;
  /**
   * Dedup identity override. Payment events navigate to their order, but
   * redelivery dedup must stay per payment attempt — two attempts on one
   * order are distinct money truths, while one redelivered webhook is not.
   */
  dedupId?: string;
  recipientId: string;
  title: string;
  body: string | null;
}

function eventKeyFor(input: RecordTxEventInput, extra?: { toStatus?: string; outcome?: "succeeded" | "failed" }): string {
  if (input.kind === "ORDER_CREATED") return orderCreatedKey(input.entityId);
  if (input.kind === "ORDER_STATUS_CHANGED") return orderStatusKey(input.entityId, extra?.toStatus || "");
  if (input.kind === "BOOKING_CREATED") return bookingCreatedKey(input.entityId);
  if (input.kind === "BOOKING_STATUS_CHANGED") return bookingStatusKey(input.entityId, extra?.toStatus || "");
  return paymentOutcomeKey(input.dedupId || input.entityId, extra?.outcome === "failed" ? "failed" : "succeeded");
}

function isUniqueConflict(err: any): boolean {
  return !!err && (err.code === "P2002" || String(err.message || "").includes("Unique constraint"));
}

/**
 * Persist one transaction event idempotently, then deliver best-effort.
 * Resolves with the row (existing on redelivery). Throws ONLY on
 * non-conflict persistence failures — callers catch, log, and keep
 * their authoritative response untouched. Realtime + push delivery
 * failures never throw: GET recovery is the authority, sockets are additive.
 */
export async function recordTransactionEvent(
  db: any,
  input: RecordTxEventInput,
  extra?: { toStatus?: string; outcome?: "succeeded" | "failed" }
): Promise<any> {
  if (!input || typeof input.recipientId !== "string" || !input.recipientId) return null;
  if (!input.entityId || !(TX_EVENT_KINDS as readonly string[]).includes(input.kind)) return null;
  const eventKey = eventKeyFor(input, extra);
  const title = cleanText(input.title, TX_EVENT_LIMITS.titleMax) || "Transaction update";
  const body = cleanText(input.body, TX_EVENT_LIMITS.bodyMax);
  try {
    const row = await db.transactionEvent.create({
      data: {
        recipientId: input.recipientId,
        kind: input.kind,
        entityType: input.entityType,
        entityId: input.entityId,
        eventKey,
        title,
        body,
      },
    });
    const dto = toPublicTxEvent(row);
    try {
      emitToUser(input.recipientId, "tx-event", dto);
    } catch {
      /* sockets are additive; GET recovery is authoritative */
    }
    try {
      await sendPushNotification(input.recipientId, title, body || title);
    } catch {
      /* push degrades silently without VAPID/subscriptions */
    }
    return row;
  } catch (e: any) {
    if (isUniqueConflict(e)) {
      // Redelivery converged: return the canonical row, no duplicate.
      return db.transactionEvent.findUnique({ where: { eventKey } });
    }
    throw e;
  }
}
