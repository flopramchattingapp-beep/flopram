"use client";

import { Receipt, CalendarClock, ChevronRight } from "lucide-react";
import type { Booking, CustomerOrder, TransactionContext } from "@/lib/types";
import { formatBookingWhen, formatCents } from "@/lib/types";
import { StatusPill } from "@/components/OrderBits";
import { BookingStatusPill } from "@/components/BookingBits";

interface TransactionContextCardProps {
  context: TransactionContext;
  /** Navigate to the existing detail UI (never a duplicate screen). */
  onView: (context: TransactionContext) => void;
  /** Dismiss the card without touching the conversation. */
  onDismiss?: () => void;
}

/**
 * Compact contextual header for a conversation opened around one live
 * transaction. ORDER vs BOOKING is explicit; the reference, real status,
 * and (for bookings) timezone-qualified time come from the server
 * projection — the client renders, never decides.
 */
export default function TransactionContextCard({ context, onView, onDismiss }: TransactionContextCardProps) {
  const isOrder = context.kind === "order";
  const Icon = isOrder ? Receipt : CalendarClock;
  const item = context.item as CustomerOrder & Booking;
  const reference = isOrder ? (item as CustomerOrder).orderNumber : (item as Booking).bookingNumber;
  const businessName =
    item.business?.businessName || item.business?.username || "Business";
  const detail = isOrder
    ? formatCents((item as CustomerOrder).totalCents, (item as CustomerOrder).currency)
    : formatBookingWhen(item as Booking);

  return (
    <div
      className="relative z-10 mx-3 mt-2 rounded-2xl bg-surface border border-line-subtle px-3.5 py-2.5"
      aria-label={`${isOrder ? "Order" : "Booking"} context: ${reference}`}
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
            isOrder
              ? "bg-sky-500/10 border border-sky-500/20 text-sky-300"
              : "bg-emerald-500/10 border border-emerald-500/20 text-emerald-300"
          }`}
        >
          <Icon className="w-4 h-4" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-micro font-semibold tracking-[0.14em] uppercase text-ink-faint">
            {isOrder ? "Order" : "Booking"}
          </span>
          <span className="block text-body-sm font-semibold text-ink-primary truncate tabular-nums">
            {reference}
          </span>
          <span className="block text-caption text-ink-tertiary truncate tabular-nums">{detail}</span>
        </span>
        {isOrder ? (
          <StatusPill status={(item as CustomerOrder).status} />
        ) : (
          <BookingStatusPill status={(item as Booking).status} />
        )}
      </div>
      <div className="flex items-center gap-2 mt-2">
        <span className="flex-1 min-w-0 text-caption text-ink-faint truncate">{businessName}</span>
        <button
          onClick={() => onView(context)}
          aria-label={isOrder ? `View order ${reference}` : `View booking ${reference}`}
          className="inline-flex items-center gap-1 min-h-[44px] px-3 rounded-xl text-body-sm font-semibold text-sky-300 active:opacity-70"
        >
          {isOrder ? "View order" : "View booking"}
          <ChevronRight className="w-4 h-4" aria-hidden />
        </button>
      </div>
      {onDismiss && (
        <button
          onClick={onDismiss}
          aria-label="Dismiss context"
          className="absolute top-2 right-2 w-8 h-8 rounded-full text-ink-faint hover:text-ink-primary active:scale-95 text-sm leading-none"
        >
          ×
        </button>
      )}
    </div>
  );
}
