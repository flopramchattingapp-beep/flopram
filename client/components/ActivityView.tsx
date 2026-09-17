"use client";

import { useState, useEffect } from "react";
import { Activity, ChevronLeft, MessageCircle, Receipt, CalendarClock } from "lucide-react";
import type { ActivityFeedItem, ActivityResponse, Booking, CustomerOrder } from "@/lib/types";
import { formatBookingWhen, formatCents, paymentStatusLabel } from "@/lib/types";
import { activityApi } from "@/lib/api";
import FlopramAvatar from "@/components/ui/FlopramAvatar";
import FlopramButton from "@/components/ui/FlopramButton";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatusPill } from "@/components/OrderBits";
import { BookingStatusPill } from "@/components/BookingBits";

interface ActivityViewProps {
  /** Full-screen shell on phones, inline content when embedded. */
  layout: "overlay" | "embedded";
  onBack?: () => void;
  /** Open a DM with the business. Absent hides chat actions. */
  onChat?: (
    owner: { id: string; username: string; avatar: string | null },
    tx?: { kind: "order" | "booking"; id: string } | null
  ) => void;
  /** Open an order/booking in its existing detail view. */
  onViewOrder?: (id: string) => void;
  onViewBooking?: (id: string) => void;
}

type Segment = "all" | "orders" | "bookings";

function ownerOf(item: CustomerOrder | Booking): { id: string; username: string; avatar: string | null } | null {
  const b = (item as CustomerOrder | Booking).business;
  const id = (b as { userId?: string } | null)?.userId;
  if (!id) return null;
  return { id, username: b?.username || "", avatar: b?.avatar || null };
}

function displayName(item: CustomerOrder | Booking): string {
  const b = item.business;
  return b?.businessName || b?.username || "Business";
}

/**
 * Customer operations hub: one bounded read-only feed over the existing
 * Order + Booking domains. Rows deep-link into the existing detail
 * views; chat reuses the existing business conversation. Counts and
 * rows come from one server projection — never merged from unbounded
 * client fetches.
 */
export default function ActivityView({ layout, onBack, onChat, onViewOrder, onViewBooking }: ActivityViewProps) {
  const [data, setData] = useState<ActivityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [segment, setSegment] = useState<Segment>("all");

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res: any = await activityApi.get();
      setData({
        counts: {
          activeOrders: Number(res?.counts?.activeOrders) || 0,
          upcomingBookings: Number(res?.counts?.upcomingBookings) || 0,
          awaitingBusiness: Number(res?.counts?.awaitingBusiness) || 0,
        },
        feed: Array.isArray(res?.feed) ? res.feed : [],
      });
    } catch (err: any) {
      setError(err?.message || "Could not load your activity.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const feed = (data?.feed || []).filter((f) =>
    segment === "all" ? true : segment === "orders" ? f.kind === "order" : f.kind === "booking"
  );

  const shell = (children: React.ReactNode) =>
    layout === "overlay" ? (
      <div className="fixed inset-0 z-40 bg-background flex flex-col" role="dialog" aria-label="Activity">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-line-subtle">
          {onBack && (
            <button onClick={onBack} aria-label="Back" className="w-10 h-10 min-w-[44px] min-h-[44px] rounded-full bg-white/[0.06] flex items-center justify-center text-ink-secondary active:scale-95">
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}
          <h2 className="text-ink-primary font-bold text-lg">Activity</h2>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">{children}</div>
      </div>
    ) : (
      <div className="space-y-4">{children}</div>
    );

  const row = (f: ActivityFeedItem) => {
    const key = `${f.kind}-${(f.item as { id: string }).id}`;
    const open =
      f.kind === "order"
        ? onViewOrder
          ? () => onViewOrder((f.item as { id: string }).id)
          : undefined
        : onViewBooking
          ? () => onViewBooking((f.item as { id: string }).id)
          : undefined;
    const owner = ownerOf(f.item as CustomerOrder | Booking);
    const summary =
      f.kind === "order"
        ? (() => {
            const o = f.item as CustomerOrder;
            const base = `${o.orderNumber} · ${formatCents(o.totalCents, o.currency)}`;
            const pay = paymentStatusLabel(o.payment?.status);
            return pay ? `${base} · Payment: ${pay}` : base;
          })()
        : (() => {
            const b = f.item as Booking;
            return `${b.bookingNumber} · ${formatBookingWhen(b)}`;
          })();
    const Icon = f.kind === "order" ? Receipt : CalendarClock;
    return (
      <div
        key={key}
        className="rounded-2xl bg-surface border border-line-subtle px-4 py-3"
      >
        <div className="flex items-center gap-3">
          <FlopramAvatar
            username={displayName(f.item as CustomerOrder | Booking)}
            src={(f.item as CustomerOrder | Booking).business?.avatar}
            size="md"
          />
          <button
            onClick={open}
            disabled={!open}
            className="flex-1 min-w-0 text-left min-h-[44px] disabled:cursor-default"
            aria-label={open ? `Open ${f.kind} details` : undefined}
          >
            <span className="flex items-center gap-1.5 text-micro font-semibold tracking-[0.12em] uppercase text-ink-faint">
              <Icon className="w-3 h-3" aria-hidden />
              {f.kind === "order" ? "Order" : "Booking"}
            </span>
            <span className="block text-body-sm font-semibold text-ink-primary truncate mt-0.5">
              {displayName(f.item as CustomerOrder | Booking)}
            </span>
            <span className="block text-caption text-ink-tertiary truncate mt-0.5 tabular-nums">{summary}</span>
          </button>
          {f.kind === "order" ? (
            <StatusPill status={(f.item as CustomerOrder).status} />
          ) : (
            <BookingStatusPill status={(f.item as Booking).status} />
          )}
        </div>
        {(open || (onChat && owner)) && (
          <div className="flex gap-2 mt-2.5">
            {open && (
              <FlopramButton variant="secondary" size="sm" onClick={open} className="flex-1 min-h-[44px]">
                View details
              </FlopramButton>
            )}
            {onChat && owner && (
              <FlopramButton
                variant="ghost"
                size="sm"
                onClick={() => onChat(owner, { kind: f.kind, id: (f.item as { id: string }).id })}
                className="min-h-[44px]"
                aria-label={`Message ${displayName(f.item as CustomerOrder | Booking)}`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <MessageCircle className="w-4 h-4" aria-hidden /> Message
                </span>
              </FlopramButton>
            )}
          </div>
        )}
      </div>
    );
  };

  return shell(
    <>
      {loading ? (
        <div className="space-y-3" aria-label="Loading activity">
          <Skeleton className="h-[76px] rounded-2xl" shimmer />
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[92px] rounded-2xl" shimmer />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl bg-surface border border-line-subtle px-4 py-8 text-center" role="alert">
          <p className="text-body text-ink-secondary">{error}</p>
          <FlopramButton variant="secondary" size="sm" className="mt-3 min-h-[44px]" onClick={load}>
            Retry
          </FlopramButton>
        </div>
      ) : !data || data.feed.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-line-subtle px-4 py-10 text-center">
          <Activity className="w-8 h-8 text-ink-faint mx-auto" aria-hidden />
          <p className="text-body font-semibold text-ink-primary mt-3">Nothing here yet</p>
          <p className="text-body-sm text-ink-tertiary mt-1">
            Orders you place and services you book will appear here with their live status.
          </p>
        </div>
      ) : (
        <>
          {data.counts.awaitingBusiness > 0 && (
            <div className="rounded-2xl bg-amber-500/[0.07] border border-amber-500/20 px-4 py-3">
              <p className="text-body-sm text-ink-primary">
                <span className="font-semibold tabular-nums">{data.counts.awaitingBusiness}</span>{" "}
                awaiting a business response — open one to check it or send a message.
              </p>
            </div>
          )}
          <div role="tablist" aria-label="Activity filter" className="flex rounded-full bg-surface border border-line-subtle p-1 gap-1">
            {(
              [
                { id: "all", label: "All" },
                { id: "orders", label: "Orders" },
                { id: "bookings", label: "Bookings" },
              ] as { id: Segment; label: string }[]
            ).map((s) => (
              <button
                key={s.id}
                role="tab"
                aria-selected={segment === s.id}
                onClick={() => setSegment(s.id)}
                className={`flex-1 min-h-[36px] rounded-full text-[13px] font-semibold transition-all active:scale-[0.98] ${
                  segment === s.id ? "bg-white text-black shadow" : "text-white/55 hover:text-ink-primary"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
          {feed.length === 0 ? (
            <p className="text-body-sm text-ink-tertiary text-center py-6">
              Nothing in this view yet.
            </p>
          ) : (
            <div className="space-y-2.5">{feed.map(row)}</div>
          )}
        </>
      )}
    </>
  );
}
