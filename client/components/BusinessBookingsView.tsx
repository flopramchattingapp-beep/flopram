"use client";

import { useState, useEffect } from "react";
import { CalendarClock } from "lucide-react";
import type { Booking, BookingStatus } from "@/lib/types";
import { formatBookingWhen } from "@/lib/types";
import { businessBookingApi } from "@/lib/api";
import FlopramAvatar from "@/components/ui/FlopramAvatar";
import FlopramButton from "@/components/ui/FlopramButton";
import { Skeleton } from "@/components/ui/Skeleton";
import { BookingStatusPill, BookingTimeline } from "@/components/BookingBits";

const NEXT_ACTIONS: { from: BookingStatus; label: string; to: BookingStatus }[] = [
  { from: "REQUESTED", label: "Confirm booking", to: "CONFIRMED" },
  { from: "CONFIRMED", label: "Start appointment", to: "IN_PROGRESS" },
  { from: "IN_PROGRESS", label: "Mark completed", to: "COMPLETED" },
];

const BUSINESS_CANCELLABLE: BookingStatus[] = ["REQUESTED", "CONFIRMED"];

interface BusinessBookingsViewProps {
  /** Message a customer about their booking. Absent hides the action. */
  onChat?: (
    customer: { id: string; username: string; avatar: string | null },
    tx?: { kind: "order" | "booking"; id: string } | null
  ) => void;
}

/**
 * Owner booking queue: incoming requests, confirmation along the single
 * valid path, cancellation and no-shows. Status only — scheduled times
 * never change here.
 */
export default function BusinessBookingsView({ onChat }: BusinessBookingsViewProps) {
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Booking | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [acting, setActing] = useState(false);

  const load = async () => {
    try {
      const list: any = await businessBookingApi.list();
      setBookings(Array.isArray(list) ? list : []);
      setError(null);
    } catch (err: any) {
      setError(err?.message || "Could not load bookings.");
    }
  };

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    setDetailLoading(true);
    businessBookingApi
      .get(selectedId)
      .then((d: any) => setDetail(d))
      .catch(() => setDetail(null))
      .finally(() => setDetailLoading(false));
  }, [selectedId]);

  const applyStatus = async (to: BookingStatus, confirmText?: string) => {
    if (!detail || acting) return;
    if (confirmText && !window.confirm(confirmText)) return;
    setActing(true);
    try {
      const updated: any = await businessBookingApi.setStatus(detail.id, to);
      setDetail(updated);
      setBookings((prev) => (prev || []).map((b) => (b.id === updated.id ? updated : b)));
    } catch (err: any) {
      setError(err?.message || "Could not update this booking.");
    } finally {
      setActing(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-2" aria-label="Loading bookings">
        {[0, 1].map((i) => (
          <Skeleton key={i} className="h-20 rounded-2xl" shimmer />
        ))}
      </div>
    );
  }

  if (selectedId) {
    if (detailLoading) {
      return (
        <div className="space-y-2" aria-label="Loading booking">
          <Skeleton className="h-24 rounded-2xl" shimmer />
          <Skeleton className="h-40 rounded-2xl" shimmer />
        </div>
      );
    }
    if (!detail) {
      return (
        <div className="text-center py-6">
          <p className="text-body-sm text-ink-tertiary">This booking is no longer available.</p>
          <FlopramButton variant="secondary" size="sm" className="mt-3" onClick={() => setSelectedId(null)}>
            Back to bookings
          </FlopramButton>
        </div>
      );
    }
    const next = NEXT_ACTIONS.find((a) => a.from === detail.status);
    return (
      <div className="flex flex-col gap-3">
        <button
          onClick={() => setSelectedId(null)}
          className="self-start text-body-sm font-semibold text-sky-300 active:opacity-70 min-h-[32px]"
        >
          ← All bookings
        </button>
        <div className="flex items-center justify-between gap-2">
          <p className="text-body-sm font-semibold text-ink-primary tabular-nums">{detail.bookingNumber}</p>
          <BookingStatusPill status={detail.status} />
        </div>
        <div className="flex items-center gap-3 rounded-2xl bg-surface border border-line-subtle px-4 py-3">
          <FlopramAvatar username={detail.customer?.username} src={detail.customer?.avatar} size="md" />
          <div className="min-w-0">
            <p className="text-body-sm font-semibold text-ink-primary truncate">
              {detail.customer?.username || "Customer"}
            </p>
            <p className="text-caption text-ink-tertiary truncate">{detail.serviceName}</p>
          </div>
        </div>
        <p className="text-body-sm text-ink-tertiary tabular-nums">{formatBookingWhen(detail)}</p>
        {detail.customerNote && (
          <p className="text-body-sm text-ink-secondary">Customer note: {detail.customerNote}</p>
        )}
        {detail.cancelReason && (
          <p className="text-body-sm text-ink-tertiary">Cancellation note: {detail.cancelReason}</p>
        )}
        <BookingTimeline booking={detail} />
        <div className="flex flex-wrap gap-2">
          {next && (
            <FlopramButton variant="accent" size="sm" disabled={acting} onClick={() => applyStatus(next.to)}>
              {next.label}
            </FlopramButton>
          )}
          {detail.status === "CONFIRMED" && (
            <FlopramButton
              variant="secondary"
              size="sm"
              disabled={acting}
              onClick={() => applyStatus("NO_SHOW", "Mark this booking as a no-show?")}
            >
              Mark no-show
            </FlopramButton>
          )}
          {BUSINESS_CANCELLABLE.includes(detail.status) && (
            <FlopramButton
              variant="danger"
              size="sm"
              disabled={acting}
              onClick={() => applyStatus("CANCELLED", "Cancel this booking? The customer will see it as cancelled.")}
            >
              Cancel booking
            </FlopramButton>
          )}
          {onChat && detail.customer?.id && (
            <FlopramButton
              variant="secondary"
              size="sm"
              onClick={() =>
                onChat(
                  {
                    id: detail.customer!.id!,
                    username: detail.customer!.username || "",
                    avatar: detail.customer!.avatar || null,
                  },
                  { kind: "booking", id: detail.id }
                )
              }
            >
              Message customer
            </FlopramButton>
          )}
        </div>
        {error && (
          <p role="alert" className="text-body-sm text-red-400">{error}</p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {error && (
        <p className="rounded-xl bg-danger-dim border border-danger/25 px-3 py-2 text-caption text-ink-primary">{error}</p>
      )}
      {(!bookings || bookings.length === 0) && (
        <div className="rounded-2xl bg-surface border border-line-subtle px-4 py-8 text-center">
          <CalendarClock className="w-7 h-7 text-ink-faint mx-auto" aria-hidden />
          <p className="text-body font-semibold text-ink-primary mt-2">No bookings yet</p>
          <p className="text-body-sm text-ink-tertiary mt-1">
            New requests appear here. Set your weekly hours so customers can pick a time.
          </p>
        </div>
      )}
      {(bookings || []).map((b) => (
        <button
          key={b.id}
          onClick={() => setSelectedId(b.id)}
          className="w-full text-left rounded-2xl bg-surface border border-line-subtle px-4 py-3 active:scale-[0.99] transition-transform min-h-[44px]"
        >
          <span className="flex items-center gap-3">
            <FlopramAvatar username={b.customer?.username} src={b.customer?.avatar} size="md" />
            <span className="flex-1 min-w-0">
              <span className="block text-body-sm font-semibold text-ink-primary truncate">
                {b.serviceName} · {b.customer?.username || "Customer"}
              </span>
              <span className="block text-caption text-ink-tertiary truncate mt-0.5 tabular-nums">
                {b.bookingNumber} · {formatBookingWhen(b)}
              </span>
            </span>
            <BookingStatusPill status={b.status} />
          </span>
        </button>
      ))}
    </div>
  );
}
