"use client";

import { useState, useEffect, useCallback } from "react";
import { Bell, ChevronLeft, Receipt, CalendarClock, CircleDollarSign } from "lucide-react";
import type { TxNotification } from "@/lib/types";
import { formatDateTime } from "@/lib/types";
import { notificationsApi } from "@/lib/api";
import { useSocket } from "@/hooks/useSocket";
import FlopramButton from "@/components/ui/FlopramButton";
import { Skeleton } from "@/components/ui/Skeleton";

interface NotificationsViewProps {
  /** Full-screen shell on phones, inline content when embedded. */
  layout: "overlay" | "embedded";
  onBack?: () => void;
  /** Open an order/booking in its existing detail view. */
  onViewOrder?: (id: string) => void;
  onViewBooking?: (id: string) => void;
}

function kindIcon(kind: string) {
  if (kind.startsWith("BOOKING")) return CalendarClock;
  if (kind.startsWith("PAYMENT")) return CircleDollarSign;
  return Receipt;
}

function kindLabel(kind: string): string {
  if (kind.startsWith("BOOKING")) return "Booking";
  if (kind.startsWith("PAYMENT")) return "Payment";
  return "Order";
}

/**
 * Transaction notifications: what happened, derived from authoritative
 * server state. Rows deep-link into the existing Order/Booking detail
 * screens; the GET list is always the authority (socket pushes only
 * trigger a refetch, so reconnects recover cleanly).
 */
export default function NotificationsView({ layout, onBack, onViewOrder, onViewBooking }: NotificationsViewProps) {
  const [items, setItems] = useState<TxNotification[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const list: any = await notificationsApi.list();
      setItems(Array.isArray(list) ? list : []);
      setError(null);
    } catch (err: any) {
      setError(err?.message || "Could not load notifications.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  // Additive realtime: a pushed event only triggers the authoritative
  // refetch — never trusted as data itself.
  useSocket({
    onTxEvent: () => {
      load();
    },
  });

  const open = async (n: TxNotification) => {
    // Mark-read is best-effort and never blocks navigation.
    if (!n.read) {
      setItems((prev) => (prev ? prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)) : prev));
      try {
        await notificationsApi.markRead(n.id);
      } catch {
        /* stays locally read; server remains authority on refetch */
      }
    }
    if (n.entityType === "booking") onViewBooking?.(n.entityId);
    else onViewOrder?.(n.entityId);
  };

  const shell = (children: React.ReactNode) =>
    layout === "overlay" ? (
      <div className="fixed inset-0 z-40 bg-background flex flex-col" role="dialog" aria-label="Notifications">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-line-subtle">
          {onBack && (
            <button onClick={onBack} aria-label="Back" className="w-10 h-10 min-w-[44px] min-h-[44px] rounded-full bg-white/[0.06] flex items-center justify-center text-ink-secondary active:scale-95">
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}
          <h2 className="text-ink-primary font-bold text-lg">Notifications</h2>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">{children}</div>
      </div>
    ) : (
      <div className="space-y-4">{children}</div>
    );

  return shell(
    <>
      {loading ? (
        <div className="space-y-3" aria-label="Loading notifications">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[76px] rounded-2xl" shimmer />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl bg-surface border border-line-subtle px-4 py-8 text-center" role="alert">
          <p className="text-body text-ink-secondary">{error}</p>
          <FlopramButton variant="secondary" size="sm" className="mt-3 min-h-[44px]" onClick={() => { setLoading(true); load(); }}>
            Retry
          </FlopramButton>
        </div>
      ) : !items || items.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-line-subtle px-4 py-10 text-center">
          <Bell className="w-8 h-8 text-ink-faint mx-auto" aria-hidden />
          <p className="text-body font-semibold text-ink-primary mt-3">You're all caught up</p>
          <p className="text-body-sm text-ink-tertiary mt-1">
            Order, booking, and payment updates will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5" role="list" aria-label="Transaction notifications">
          {items.map((n) => {
            const Icon = kindIcon(n.kind);
            const when = formatDateTime(n.createdAt);
            return (
              <div
                key={n.id}
                role="listitem"
                className={`rounded-2xl border px-4 py-3 ${n.read ? "bg-surface border-line-subtle" : "bg-surface-elevated border-line-strong"}`}
              >
                <button
                  onClick={() => open(n)}
                  className="w-full text-left min-h-[44px]"
                  aria-label={`Open ${kindLabel(n.kind).toLowerCase()} notification: ${n.title}`}
                >
                  <span className="flex items-start gap-3">
                    <span aria-hidden className="w-9 h-9 rounded-xl bg-surface border border-line-subtle flex items-center justify-center flex-shrink-0 mt-0.5">
                      <Icon className="w-4 h-4 text-ink-tertiary" />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="flex items-center gap-2">
                        <span className="text-micro font-semibold tracking-[0.12em] uppercase text-ink-faint">
                          {kindLabel(n.kind)}
                        </span>
                        {!n.read && (
                          <span aria-label="Unread" className="w-2 h-2 rounded-full bg-sky-400 flex-shrink-0" />
                        )}
                      </span>
                      <span className="block text-body-sm font-semibold text-ink-primary mt-0.5 break-words">
                        {n.title}
                      </span>
                      {n.body && (
                        <span className="block text-caption text-ink-tertiary mt-0.5 break-words">{n.body}</span>
                      )}
                      {when && (
                        <span className="block text-caption text-ink-faint mt-0.5 tabular-nums">{when}</span>
                      )}
                    </span>
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
