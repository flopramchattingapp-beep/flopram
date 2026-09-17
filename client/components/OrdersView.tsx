"use client";

import { useState, useEffect } from "react";
import { Receipt, ChevronLeft, MessageCircle } from "lucide-react";
import type { CustomerOrder } from "@/lib/types";
import { formatCents } from "@/lib/types";
import { orderApi } from "@/lib/api";
import { useDeviceContext } from "@/context/DeviceContext";
import FlopramAvatar from "@/components/ui/FlopramAvatar";
import FlopramButton from "@/components/ui/FlopramButton";
import Modal from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import VerifiedBadge from "@/components/VerifiedBadge";
import { StatusPill, OrderTimeline, OrderLines } from "@/components/OrderBits";
import OrderPaymentSection from "@/components/OrderPaymentSection";

interface OrdersViewProps {
  /** Full-screen shell on phones, inline content when embedded. */
  layout: "overlay" | "embedded";
  onBack?: () => void;
  /** Open a DM with the business. Absent hides chat actions. */
  onChat?: (
    owner: { id: string; username: string; avatar: string | null },
    tx?: { kind: "order" | "booking"; id: string } | null
  ) => void;
  /** Open one order's detail immediately (hub deep-link). */
  initialSelectedId?: string | null;
}

/**
 * Customer order history: list → detail. Snapshot-based record with a
 * live payment section (authoritative PaymentAttempt state only).
 * Embedded in Settings on desktop, overlay
 * on phones.
 */
export default function OrdersView({ layout, onBack, onChat, initialSelectedId }: OrdersViewProps) {
  const { isMobile } = useDeviceContext();
  const [orders, setOrders] = useState<CustomerOrder[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId ?? null);
  const [detail, setDetail] = useState<CustomerOrder | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    setLoading(true);
    orderApi
      .list()
      .then((list: any) => {
        setOrders(Array.isArray(list) ? list : []);
        setError(null);
      })
      .catch((err: any) => setError(err?.message || "Could not load your orders."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    setDetailLoading(true);
    orderApi
      .get(selectedId)
      .then((d: any) => setDetail(d))
      .catch(() => setDetail(null))
      .finally(() => setDetailLoading(false));
  }, [selectedId]);

  const handleCancel = async () => {
    if (!detail || cancelling) return;
    if (!window.confirm(`Cancel order ${detail.orderNumber}? The business will see the cancellation.`)) return;
    setCancelling(true);
    try {
      const updated: any = await orderApi.cancel(detail.id);
      setDetail(updated);
      setOrders((prev) => (prev || []).map((o) => (o.id === updated.id ? { ...o, status: updated.status } : o)));
    } catch (err: any) {
      setError(err?.message || "Could not cancel this order.");
    } finally {
      setCancelling(false);
    }
  };

  const list = (
    <div className="flex flex-col gap-2.5 px-5 py-4">
      {loading && (
        <div className="space-y-2" aria-label="Loading orders">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 rounded-2xl" shimmer />
          ))}
        </div>
      )}
      {!loading && error && !orders?.length && (
        <div className="rounded-2xl bg-danger-dim border border-danger/25 px-4 py-4 text-center">
          <p className="text-body-sm text-ink-primary">{error}</p>
          <FlopramButton variant="secondary" size="sm" className="mt-3" onClick={() => window.location.reload()}>
            Retry
          </FlopramButton>
        </div>
      )}
      {!loading && !error && orders?.length === 0 && (
        <div className="flex flex-col items-center text-center px-6 py-12">
          <span className="w-16 h-16 rounded-full bg-surface border border-line-subtle flex items-center justify-center mb-3">
            <Receipt className="w-7 h-7 text-ink-faint" />
          </span>
          <p className="text-h4 text-ink-primary">No orders yet.</p>
          <p className="text-body-sm text-ink-tertiary mt-1 max-w-[260px]">
            Orders you place from business catalogs will appear here.
          </p>
        </div>
      )}
      {orders !== null &&
        orders.length > 0 &&
        orders.map((o) => {
          const name = o.business?.businessName || o.business?.username || "Business";
          return (
            <button
              key={o.id}
              onClick={() => setSelectedId(o.id)}
              aria-label={`Open order ${o.orderNumber} from ${name}`}
              className="w-full flex items-center gap-3 p-3.5 rounded-2xl bg-surface border border-line-subtle active:scale-[0.99] transition-transform text-left"
            >
              <FlopramAvatar username={name} src={o.business?.avatar || undefined} size="md" showStatus={false} />
              <span className="flex-1 min-w-0">
                <span className="flex items-center gap-1.5 text-body-sm font-semibold text-ink-primary truncate">
                  <span className="truncate">{name}</span>
                  {o.business?.isVerified && <VerifiedBadge size={13} />}
                </span>
                <span className="block text-caption text-ink-tertiary mt-0.5 font-mono">
                  {o.orderNumber} · {o.itemCount === 1 ? "1 item" : `${o.itemCount} items`}
                </span>
              </span>
              <span className="flex flex-col items-end gap-1.5 flex-shrink-0">
                <StatusPill status={o.status} />
                <span className="text-body-sm font-semibold text-ink-primary tabular-nums">
                  {formatCents(o.totalCents, o.currency)}
                </span>
              </span>
            </button>
          );
        })}
    </div>
  );

  const detailView = detailLoading ? (
    <div className="space-y-2.5 px-5 py-4" aria-label="Loading order">
      <Skeleton className="h-24 rounded-2xl" shimmer />
      <Skeleton className="h-40 rounded-2xl" shimmer />
    </div>
  ) : !detail ? (
    <div className="px-5 py-10 text-center">
      <p className="text-body text-ink-tertiary">This order is no longer available.</p>
      <FlopramButton variant="secondary" size="sm" className="mt-3" onClick={() => setSelectedId(null)}>
        Back to orders
      </FlopramButton>
    </div>
  ) : (
    <div className="flex flex-col gap-3 px-5 py-4">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-body-sm text-ink-secondary">{detail.orderNumber}</span>
        <StatusPill status={detail.status} />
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
        <p className="text-caption text-ink-faint mt-1">Record total. Payment state below is authoritative.</p>
      </div>
      <OrderPaymentSection
        orderId={detail.id}
        orderStatus={detail.status}
        totalCents={detail.totalCents}
        currency={detail.currency}
        orderNumber={detail.orderNumber}
        businessName={detail.business?.businessName || detail.business?.username || null}
      />
      {detail.customerNote && (
        <div className="rounded-2xl bg-surface border border-line-subtle px-4 py-3">
          <p className="text-micro font-semibold tracking-[0.14em] uppercase text-ink-faint mb-1">Your note</p>
          <p className="text-body-sm text-ink-secondary whitespace-pre-wrap break-words">{detail.customerNote}</p>
        </div>
      )}
      <div className="flex flex-col gap-2">
        {detail.business && onChat && (
          <FlopramButton
            variant="secondary"
            fullWidth
            onClick={() =>
              onChat(
                {
                  id: detail.business!.userId || (detail.business as any).id || "",
                  username: detail.business!.username || "business",
                  avatar: detail.business!.avatar || null,
                },
                { kind: "order", id: detail.id }
              )
            }
          >
            <MessageCircle className="w-4 h-4" /> Chat with business
          </FlopramButton>
        )}
        {detail.status === "PENDING" && (
          <FlopramButton variant="ghost" fullWidth disabled={cancelling} onClick={handleCancel}>
            {cancelling ? "Cancelling…" : "Cancel this order"}
          </FlopramButton>
        )}
      </div>
    </div>
  );

  const content = selectedId ? detailView : list;

  if (layout === "embedded") return <div className="flex flex-col min-h-0">{content}</div>;

  if (isMobile) {
    return (
      <div className="fixed inset-0 z-50 bg-background-primary flex flex-col animate-slide-in-right">
        <div className="safe-area-top flex-shrink-0" />
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-line-subtle flex-shrink-0">
          <button
            onClick={() => (selectedId ? setSelectedId(null) : onBack?.())}
            aria-label={selectedId ? "Back to orders" : "Close orders"}
            className="w-10 h-10 rounded-full bg-surface border border-line-subtle flex items-center justify-center text-ink-secondary hover:text-ink-primary active:scale-95 transition-all"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="text-body font-semibold text-ink-primary">
            {selectedId && detail ? detail.orderNumber : "Your orders"}
          </span>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">{content}</div>
        <div className="safe-area-bottom flex-shrink-0" />
      </div>
    );
  }

  return (
    <Modal
      title={selectedId && detail ? detail.orderNumber : "Your orders"}
      subtitle="Snapshot record · live payment state"
      onClose={() => (selectedId ? setSelectedId(null) : onBack?.())}
      size="md"
    >
      <div className="max-h-[65vh] overflow-y-auto overscroll-contain">{content}</div>
    </Modal>
  );
}
