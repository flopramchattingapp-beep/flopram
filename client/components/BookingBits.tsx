"use client";

import { Check, X } from "lucide-react";
import type { BookingStatus } from "@/lib/types";
import { formatBookingWhen } from "@/lib/types";
import type { Booking } from "@/lib/types";

/** Text-first status pill. Color supports, text carries the meaning. */
export function BookingStatusPill({ status }: { status: BookingStatus }) {
  const tone: Record<BookingStatus, string> = {
    REQUESTED: "bg-amber-500/10 border-amber-500/25 text-amber-300",
    CONFIRMED: "bg-sky-500/10 border-sky-500/25 text-sky-300",
    IN_PROGRESS: "bg-violet-500/10 border-violet-500/25 text-violet-300",
    COMPLETED: "bg-white/[0.06] border-white/15 text-ink-secondary",
    CANCELLED: "bg-red-500/10 border-red-500/25 text-red-400",
    NO_SHOW: "bg-red-500/10 border-red-500/25 text-red-400",
  };
  const label = status.charAt(0) + status.slice(1).toLowerCase().replace("_", "-");
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-wide ${tone[status]}`}
      aria-label={`Booking status: ${label}`}
    >
      {status === "COMPLETED" ? (
        <Check className="w-3 h-3" aria-hidden />
      ) : status === "CANCELLED" || status === "NO_SHOW" ? (
        <X className="w-3 h-3" aria-hidden />
      ) : (
        <span aria-hidden className="w-1.5 h-1.5 rounded-full bg-current" />
      )}
      {label}
    </span>
  );
}

function formatDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/**
 * Honest two-point timeline: when the booking was requested and where it
 * stands now (with the last-change date). No fabricated intermediate
 * events — later stages may add real history/reminders.
 */
export function BookingTimeline({ booking }: { booking: Booking }) {
  const current = booking.status.charAt(0) + booking.status.slice(1).toLowerCase().replace("_", "-");
  return (
    <ol className="rounded-2xl bg-surface border border-line-subtle px-4 py-3 space-y-2.5" aria-label="Booking timeline">
      <li className="flex items-center gap-3">
        <span aria-hidden className="w-2 h-2 rounded-full bg-emerald-400 flex-shrink-0" />
        <div className="min-w-0">
          <p className="text-body-sm font-medium text-ink-primary">Booking requested</p>
          <p className="text-caption text-ink-faint">
            {formatBookingWhen(booking) || formatDate(booking.createdAt)}
          </p>
        </div>
      </li>
      <li className="flex items-center gap-3">
        <span aria-hidden className="w-2 h-2 rounded-full bg-sky-400 flex-shrink-0" />
        <div className="min-w-0">
          <p className="text-body-sm font-medium text-ink-primary">Current status: {current}</p>
          <p className="text-caption text-ink-faint">Updated {formatDate(booking.updatedAt) || "recently"}</p>
        </div>
      </li>
    </ol>
  );
}
