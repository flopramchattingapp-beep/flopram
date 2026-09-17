"use client";

import { useState, useEffect } from "react";
import { ClipboardList } from "lucide-react";
import type { CustomerOrder, OrderStatus } from "@/lib/types";
import { formatCents, paymentStatusLabel, formatDateTime } from "@/lib/types";
import { businessOrderApi } from "@/lib/api";
import FlopramAvatar from "@/components/ui/FlopramAvatar";
import FlopramButton from "@/components/ui/FlopramButton";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatusPill, OrderTimeline, OrderLines } from "@/components/OrderBits";

const NEXT_ACTIONS: { from: OrderStatus; label: string; to: OrderStatus; kind: "primary" | "secondary" | "ghost" }[] = [
  { from: "PENDING", label: "Confirm order", to: "CONFIRMED", kind: "primary" },
  { from: "CONFIRMED", label: "Start processing", to: "PROCESSING", kind: "primary" },
  { from: "PROCESSING", label: "Mark ready", to: "READY", kind: "primary" },
  { from: "READY", label: "Mark completed", to: "COMPLETED", kind: "primary" },
];

const CANCELLABLE: OrderStatus[] = ["PENDING", "CONFIRMED", "PROCESSING", "READY"];

interface BusinessOrdersViewProps {
  /** Message a customer about their order. Absent hides the action. */
  onChat?: (
    customer: { id: string; username: string; avatar: string | null },
    tx?: { kind: "order" | "booking"; id: string } | null
  ) => void;
}

/**
 * Owner order queue: incoming orders, status advancement along the single
 * valid path, cancellation. Status only — snapshots never change here.
 */
export default function BusinessOrdersView({ onChat }: BusinessOrdersViewProps) {
  const [orders, setOrders] = useState<CustomerOrder[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<CustomerOrder | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [acting, setActing] = useState(false);

  const load = async () => {
    try {
      const list: any = await businessOrderApi.list();
      setOrders(Array.isArray(list) ? list : []);
      setError(null);
    } catch (err: any) {
      setError(err?.message || "Could not load orders.");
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
    businessOrderApi
      .get(selectedId)
      .then((d: any) => setDetail(d))
      .catch(() => setDetail(null))
      .finally(() => setDetailLoading(false));
  }, [selectedId]);

  const applyStatus = async (to: OrderStatus, confirmText?: string) => {
    if (!detail || acting) return;
    if (confirmText && !window.confirm(confirmText)) return;
    setActing(true);
    try {
      const updated: any = await businessOrderApi.setStatus(detail.id, to);
      setDetail(updated);
      setOrders((prev) => (prev || []).map((o) => (o.id === updated.id ? { ...o, status: updated.status } : o)));
    } catch (err: any) {
      setError(err?.message || "Could not update this order.");
    } finally {
      setActing(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-2" aria-label="Loading orders">
        {[0, 1].map((i) => (
          <Skeleton key={i} className="h-20 rounded-2xl" shimmer />
        ))}
      </div>
    );
  }

  if (selectedId) {
    if (detailLoading) {
      return (
        <div className="space-y-2" aria-label="Loading order">
          <Skeleton className="h-24 rounded-2xl" shimmer />
          <Skeleton className="h-40 rounded-2xl" shimmer />
        </div>
      );
    }
    if (!detail) {
      return (
        <div className="text-center py-6">
          <p className="text-body-sm text-ink-tertiary">This order is no longer available.</p>
          <FlopramButton variant="secondary" size="sm" className="mt-3" onClick={() => setSelectedId(null)}>
            Back to orders
          </FlopramButton>
        </div>
      );
    }
    const customerName = detail.customer?.username || "Customer";
    const next = NEXT_ACTIONS.find((a) => a.from === detail.status);
    return (
      <div className="flex flex-col gap-3">
        <button
          onClick={() => setSelectedId(null)}
          className="self-start text-body-sm font-semibold text-sky-300 active:opacity-70 min-h-[32px]"
        >
          ← All orders
        </button>
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-body-sm text-ink-secondary">{detail.orderNumber}</span>
          <StatusPill status={detail.status} />
        </div>
        <div className="flex items-center gap-2.5 rounded-2xl bg-surface border border-line-subtle px-3.5 py-2.5">
          <FlopramAvatar username={customerName} src={detail.customer?.avatar || undefined} size="sm" showStatus={false} />
          <span className="flex-1 min-w-0 text-body-sm font-semibold text-ink-primary truncate">
            {customerName}
          </span>
          {detail.customer?.id && onChat && (
            <button
              onClick={() =>
                onChat(
                  { id: detail.customer!.id!, username: customerName, avatar: detail.customer!.avatar || null },
                  { kind: "order", id: detail.id }
                )
              }
              aria-label={`Message ${customerName}`}
              className="inline-flex items-center h-9 px-3.5 rounded-full bg-surface border border-line-subtle text-caption font-semibold text-ink-secondary hover:text-ink-primary active:scale-95 transition-all flex-shrink-0"
            >
              Message
            </button>
          )}
        </div>
        <OrderTimeline status={detail.status} createdAt={detail.createdAt} updatedAt={detail.updatedAt} />
        <OrderLines lines={detail.items} />
        <div className="rounded-2xl bg-surface-elevated border border-line-strong p-4">
          <div className="flex items-baseline justify-between">
            <span className="text-body-sm text-ink-secondary">Total</span>
            <span className="text-body font-bold text-ink-primary tabular-nums">
              {formatCents(detail.totalCents, detail.currency)}
            </span>
          </div>
          <p className="text-caption text-ink-faint mt-1">Record total. No payment attached.</p>
          <p className="text-caption text-ink-tertiary mt-1 tabular-nums" aria-label={`Payment state: ${paymentStatusLabel(detail.payment?.status) ?? "Not started"}`}>
            Payment: {paymentStatusLabel(detail.payment?.status) ?? "Not started"}
            {detail.payment?.status === "SUCCEEDED" && detail.payment.completedAt
              ? ` · ${formatDateTime(detail.payment.completedAt)}`
              : detail.payment?.updatedAt
                ? ` · updated ${formatDateTime(detail.payment.updatedAt)}`
                : ""}
          </p>
        </div>
        {detail.customerNote && (
          <div className="rounded-2xl bg-surface border border-line-subtle px-4 py-3">
            <p className="text-micro font-semibold tracking-[0.14em] uppercase text-ink-faint mb-1">Customer note</p>
            <p className="text-body-sm text-ink-secondary whitespace-pre-wrap break-words">{detail.customerNote}</p>
          </div>
        )}
        {error && (
          <p className="rounded-xl bg-danger-dim border border-danger/25 px-3 py-2 text-caption text-ink-primary text-center" role="alert">
            {error}
          </p>
        )}
        <div className="flex flex-col gap-2">
          {next && (
            <FlopramButton variant={next.kind} fullWidth disabled={acting} onClick={() => applyStatus(next.to)}>
              {acting ? "Updating…" : next.label}
            </FlopramButton>
          )}
          {CANCELLABLE.includes(detail.status) && (
            <FlopramButton
              variant="ghost"
              fullWidth
              disabled={acting}
              onClick={() => applyStatus("CANCELLED", `Cancel order ${detail.orderNumber}? The customer will see the cancellation.`)}
            >
              Cancel order
            </FlopramButton>
          )}
          {detail.status === "COMPLETED" && (
            <p className="text-center text-caption text-ink-faint">Completed — kept for your records.</p>
          )}
          {detail.status === "CANCELLED" && (
            <p className="text-center text-caption text-ink-faint">Cancelled — kept for your records.</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {error && (
        <p className="rounded-xl bg-danger-dim border border-danger/25 px-3 py-2 text-caption text-ink-primary text-center" role="alert">
          {error}
        </p>
      )}
      {orders !== null && orders.length === 0 && (
        <div className="rounded-2xl border border-dashed border-white/10 px-4 py-8 text-center">
          <ClipboardList className="w-7 h-7 text-ink-faint mx-auto mb-2" />
          <p className="text-body font-semibold text-white/70">No orders yet.</p>
          <p className="text-body-sm text-white/35 mt-1">Orders customers place from your catalog will appear here.</p>
        </div>
      )}
      {(orders || []).map((o) => (
        <button
          key={o.id}
          onClick={() => setSelectedId(o.id)}
          aria-label={`Open order ${o.orderNumber}`}
          className="w-full flex items-center gap-3 p-3 rounded-2xl bg-surface border border-line-subtle active:scale-[0.99] transition-transform text-left"
        >
          <span className="flex-1 min-w-0">
            <span className="block font-mono text-body-sm text-ink-primary truncate">{o.orderNumber}</span>
            <span className="block text-caption text-ink-tertiary mt-0.5">
              {o.itemCount === 1 ? "1 item" : `${o.itemCount} items`} · {formatCents(o.totalCents, o.currency)}
            </span>
          </span>
          <StatusPill status={o.status} />
        </button>
      ))}
    </div>
  );
}
