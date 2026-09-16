"use client";

import { useState, useEffect } from "react";
import { CalendarClock, ChevronLeft, MessageCircle } from "lucide-react";
import type { Booking } from "@/lib/types";
import { formatBookingWhen } from "@/lib/types";
import { bookingApi } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";
import FlopramAvatar from "@/components/ui/FlopramAvatar";
import FlopramButton from "@/components/ui/FlopramButton";
import Modal from "@/components/ui/Modal";
import VerifiedBadge from "@/components/VerifiedBadge";
import { Skeleton } from "@/components/ui/Skeleton";
import { BookingStatusPill, BookingTimeline } from "@/components/BookingBits";

interface BookingsViewProps {
  /** Full-screen shell on phones, inline content when embedded. */
  layout: "overlay" | "embedded";
  onBack?: () => void;
  /** Open a DM with the business. Absent hides chat actions. */
  onChat?: (
    owner: { id: string; username: string; avatar: string | null },
    tx?: { kind: "order" | "booking"; id: string } | null
  ) => void;
  /** Open one booking's detail immediately (hub deep-link). */
  initialSelectedId?: string | null;
}

/**
 * Customer booking history: upcoming/past, detail, cancellation.
 * Times render in each booking's own timezone. No payment state is
 * shown — a booking is a reservation, never a charge.
 */
export default function BookingsView({ layout, onBack, onChat, initialSelectedId }: BookingsViewProps) {
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId ?? null);
  const [detail, setDetail] = useState<Booking | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const { addToast } = useToast();

  useEffect(() => {
    setLoading(true);
    bookingApi
      .list()
      .then((list: any) => {
        setBookings(Array.isArray(list) ? list : []);
        setError(null);
      })
      .catch((err: any) => setError(err?.message || "Could not load your bookings."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    setDetailLoading(true);
    bookingApi
      .get(selectedId)
      .then((d: any) => setDetail(d))
      .catch(() => setDetail(null))
      .finally(() => setDetailLoading(false));
  }, [selectedId]);

  const handleCancel = async () => {
    if (!detail || cancelling) return;
    setCancelling(true);
    try {
      const updated: any = await bookingApi.cancel(detail.id);
      setDetail(updated);
      setBookings((prev) => (prev ? prev.map((b) => (b.id === detail.id ? updated : b)) : prev));
      addToast("Cancelled", "Your booking was cancelled.");
    } catch (err: any) {
      addToast("Error", err?.message || "Could not cancel this booking.");
    } finally {
      setCancelling(false);
    }
  };

  const now = Date.now();
  const upcoming = (bookings || []).filter(
    (b) => b.startAt && new Date(b.startAt).getTime() >= now && b.status !== "CANCELLED"
  );
  const past = (bookings || []).filter(
    (b) => !b.startAt || new Date(b.startAt).getTime() < now || b.status === "CANCELLED"
  );

  const shell = (children: React.ReactNode) =>
    layout === "overlay" ? (
      <div className="fixed inset-0 z-40 bg-background flex flex-col" role="dialog" aria-label="My bookings">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-line-subtle">
          {onBack && (
            <button onClick={onBack} aria-label="Back" className="w-10 h-10 min-w-[44px] min-h-[44px] rounded-full bg-white/[0.06] flex items-center justify-center text-ink-secondary active:scale-95">
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}
          <h2 className="text-ink-primary font-bold text-lg">My bookings</h2>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">{children}</div>
      </div>
    ) : (
      <div className="space-y-4">{children}</div>
    );

  const row = (b: Booking) => (
    <button
      key={b.id}
      onClick={() => setSelectedId(b.id)}
      className="w-full text-left rounded-2xl bg-surface border border-line-subtle px-4 py-3 active:scale-[0.99] transition-transform min-h-[44px]"
    >
      <span className="flex items-center gap-3">
        <FlopramAvatar username={b.business?.businessName || b.business?.username} src={b.business?.avatar} size="md" />
        <span className="flex-1 min-w-0">
          <span className="block text-body-sm font-semibold text-ink-primary truncate">
            {b.serviceName} · {b.business?.businessName || b.business?.username || "Business"}
          </span>
          <span className="block text-caption text-ink-tertiary truncate mt-0.5 tabular-nums">
            {b.bookingNumber} · {formatBookingWhen(b)}
          </span>
        </span>
        <BookingStatusPill status={b.status} />
      </span>
    </button>
  );

  return shell(
    <>
      {loading ? (
        <div className="space-y-3" aria-label="Loading bookings">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[68px] rounded-2xl" />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl bg-surface border border-line-subtle px-4 py-8 text-center" role="alert">
          <p className="text-body text-ink-secondary">{error}</p>
        </div>
      ) : bookings && bookings.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-line-subtle px-4 py-10 text-center">
          <CalendarClock className="w-8 h-8 text-ink-faint mx-auto" aria-hidden />
          <p className="text-body font-semibold text-ink-primary mt-3">No bookings yet</p>
          <p className="text-body-sm text-ink-tertiary mt-1">
            Discover a business service and pick a time to book.
          </p>
        </div>
      ) : (
        <>
          {upcoming.length > 0 && (
            <section aria-label="Upcoming bookings">
              <h3 className="text-micro font-semibold tracking-[0.14em] uppercase text-ink-faint px-1 mb-2">
                Upcoming
              </h3>
              <div className="space-y-2">{upcoming.map(row)}</div>
            </section>
          )}
          {past.length > 0 && (
            <section aria-label="Past bookings">
              <h3 className="text-micro font-semibold tracking-[0.14em] uppercase text-ink-faint px-1 mb-2">
                Past
              </h3>
              <div className="space-y-2">{past.map(row)}</div>
            </section>
          )}
        </>
      )}

      {selectedId && (
        <Modal title="Booking" subtitle="Reservation record — payment comes later" onClose={() => setSelectedId(null)} size="md">
        {detailLoading ? (
          <div className="space-y-3 p-1" aria-label="Loading booking">
            <Skeleton className="h-6 rounded-lg" />
            <Skeleton className="h-20 rounded-xl" />
          </div>
        ) : detail ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-body-sm font-semibold text-ink-primary tabular-nums">{detail.bookingNumber}</p>
              <BookingStatusPill status={detail.status} />
            </div>
            <p className="text-body text-ink-secondary">
              {detail.serviceName} · {detail.business?.businessName || detail.business?.username}
            </p>
            <p className="text-body-sm text-ink-tertiary tabular-nums">{formatBookingWhen(detail)}</p>
            {detail.customerNote && (
              <p className="text-body-sm text-ink-secondary">Your note: {detail.customerNote}</p>
            )}
            {detail.businessNote && (
              <p className="text-body-sm text-ink-secondary">From the business: {detail.businessNote}</p>
            )}
            {detail.cancelReason && (
              <p className="text-body-sm text-ink-tertiary">Cancellation note: {detail.cancelReason}</p>
            )}
            <BookingTimeline booking={detail} />
            <div className="flex gap-3 pt-1">
              {onChat && detail.business?.userId && (
                <FlopramButton
                  variant="secondary"
                  className="flex-1 min-h-[44px]"
                  onClick={() =>
                    onChat(
                      {
                        id: detail.business!.userId!,
                        username: detail.business!.username || "",
                        avatar: detail.business!.avatar || null,
                      },
                      { kind: "booking", id: detail.id }
                    )
                  }
                >
                  <span className="inline-flex items-center gap-2">
                    <MessageCircle className="w-4 h-4" aria-hidden /> Chat
                  </span>
                </FlopramButton>
              )}
              {detail.status === "REQUESTED" && (
                <FlopramButton
                  variant="danger"
                  className="flex-1 min-h-[44px]"
                  disabled={cancelling}
                  onClick={handleCancel}
                >
                  {cancelling ? "Cancelling…" : "Cancel booking"}
                </FlopramButton>
              )}
            </div>
          </div>
        ) : (
          <p className="text-body-sm text-ink-tertiary">Could not load this booking.</p>
        )}
        </Modal>
      )}
    </>
  );
}
