"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  Minus,
  Plus,
  Trash2,
  ShoppingBag,
  ChevronLeft,
  MessageCircle,
  Store,
  Check,
} from "lucide-react";
import type { CartDto } from "@/lib/types";
import { formatCatalogPrice } from "@/lib/types";
import { cartApi, orderApi } from "@/lib/api";
import { useDeviceContext } from "@/context/DeviceContext";
import FlopramAvatar from "@/components/ui/FlopramAvatar";
import FlopramButton from "@/components/ui/FlopramButton";
import Modal from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import VerifiedBadge from "@/components/VerifiedBadge";
import { resolveMediaUrl } from "@/lib/media";

interface CartViewProps {
  onBack: () => void;
  onBrowse: () => void;
  /** Open a normal DM with a group owner. Absent where chat makes no sense. */
  onChat?: (owner: { id: string; username: string; avatar: string | null }) => void;
}

function Stepper({
  itemName,
  quantity,
  disabled,
  onChange,
}: {
  itemName: string;
  quantity: number;
  disabled?: boolean;
  onChange: (next: number) => void;
}) {
  const btn =
    "w-11 h-11 rounded-full bg-surface border border-line-subtle flex items-center justify-center text-ink-secondary hover:text-ink-primary active:scale-95 transition-all disabled:opacity-40 flex-shrink-0";
  return (
    <div className="flex items-center gap-1 flex-shrink-0" role="group" aria-label={`Quantity for ${itemName}`}>
      <button
        type="button"
        onClick={() => onChange(quantity - 1)}
        disabled={disabled || quantity <= 1}
        aria-label={`Decrease quantity for ${itemName}`}
        className={btn}
      >
        <Minus className="w-4 h-4" />
      </button>
      <span aria-live="polite" aria-label={`Quantity: ${quantity}`} className="min-w-[28px] text-center text-body font-semibold text-ink-primary tabular-nums">
        {quantity}
      </span>
      <button
        type="button"
        onClick={() => onChange(quantity + 1)}
        disabled={disabled || quantity >= 99}
        aria-label={`Increase quantity for ${itemName}`}
        className={btn}
      >
        <Plus className="w-4 h-4" />
      </button>
    </div>
  );
}

/**
 * Cart: lines of intent grouped by business. Display-only estimates —
 * nothing here reserves, orders, or charges. One honest disabled
 * next-step makes clear checkout lives in a later stage.
 */
export default function CartView({ onBack, onBrowse, onChat }: CartViewProps) {
  const { isMobile } = useDeviceContext();
  const [cart, setCart] = useState<CartDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyLine, setBusyLine] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const [note, setNote] = useState("");
  const [placing, setPlacing] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [placed, setPlaced] = useState<{ orderNumber: string; businessName: string; total: string }[] | null>(null);
  // One idempotency key per cart screen: retries reuse it, so a lost
  // response can never duplicate the batch.
  const idempotencyKey = useRef<string>(
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? (crypto as any).randomUUID()
      : `cart-${Date.now()}-${Math.floor(Math.random() * 1e9)}`
  );

  const load = useCallback(async () => {
    try {
      const data = await cartApi.get();
      setCart(data);
      setError(null);
    } catch (err: any) {
      setError(err?.message || "Could not load your cart.");
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  const mutate = async (lineId: string | null, fn: () => Promise<any>) => {
    if (lineId) setBusyLine(lineId);
    try {
      const data = await fn();
      setCart(data);
    } catch (err: any) {
      setError(err?.message || "Cart update failed. Try again.");
    } finally {
      setBusyLine(null);
    }
  };

  const handleClear = async () => {
    if (!window.confirm("Remove everything from your cart?")) return;
    setClearing(true);
    try {
      const data = await cartApi.clear();
      setCart(data);
      setError(null);
    } catch (err: any) {
      setError(err?.message || "Could not clear your cart.");
    } finally {
      setClearing(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (placing || !cart || cart.lineCount === 0) return;
    setPlacing(true);
    setPlaceError(null);
    try {
      const res: any = await orderApi.create(note.trim() || null, idempotencyKey.current);
      const created = Array.isArray(res?.orders) ? res.orders : [];
      setPlaced(
        created.map((o: any) => ({
          orderNumber: o.orderNumber,
          businessName: o.business?.businessName || o.business?.username || "Business",
          total:
            typeof o.totalCents === "number"
              ? `${o.currency || ""} ${(o.totalCents / 100).toFixed(2)}`.trim()
              : "",
        }))
      );
      setCart(await cartApi.get());
    } catch (err: any) {
      setPlaceError(err?.message || "Could not place your order. Your cart is unchanged.");
    } finally {
      setPlacing(false);
    }
  };

  const pricedCurrencies = cart
    ? [...new Set(cart.groups.flatMap((g) => g.lines).filter((l) => l.available && l.price != null && l.currency).map((l) => l.currency as string))]
    : [];
  const subtotalLine = (amount: number) => {
    // Currency shown only when every priced line shares it; mixed carts
    // stay unlabeled rather than wearing one currency's name.
    const text =
      pricedCurrencies.length === 1 ? `${pricedCurrencies[0]} ${amount.toFixed(2)}` : amount.toFixed(2);
    return (
      <span className="text-body font-bold text-ink-primary tabular-nums" aria-label={`Estimated subtotal ${text}`}>
        {text}
      </span>
    );
  };

  const body = loading ? (
    <div className="space-y-2.5 px-5 py-4" aria-label="Loading cart">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-20 rounded-2xl" shimmer />
      ))}
    </div>
  ) : placed && placed.length > 0 ? (
    <div className="flex flex-col items-center text-center px-6 py-10">
      <span className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center mb-3">
        <Check className="w-7 h-7 text-emerald-300" />
      </span>
      <p className="text-h4 text-ink-primary">Order created.</p>
      <p className="text-body-sm text-ink-tertiary mt-1 max-w-[280px]">
        {placed.length === 1
          ? "The business can now see it and will update its status."
          : "One order per business — each can now see theirs and will update its status."}
      </p>
      <div className="w-full max-w-sm mt-4 rounded-2xl bg-surface border border-line-subtle overflow-hidden" role="list" aria-label="Created orders">
        {placed.map((o, i) => (
          <div key={o.orderNumber} role="listitem" className={`flex items-center gap-3 px-4 py-3 text-left ${i > 0 ? "border-t border-white/[0.05]" : ""}`}>
            <span className="flex-1 min-w-0">
              <span className="block text-body-sm font-semibold text-ink-primary truncate">{o.businessName}</span>
              <span className="block text-caption text-ink-tertiary font-mono mt-0.5">{o.orderNumber} · Pending</span>
            </span>
            <span className="text-body-sm font-semibold text-ink-primary tabular-nums flex-shrink-0">{o.total}</span>
          </div>
        ))}
      </div>
      <p className="text-caption text-ink-faint mt-3 max-w-[280px]">
        Payment is not included yet — this only tells the business what you want.
      </p>
      <FlopramButton variant="secondary" fullWidth className="mt-4 max-w-sm" onClick={onBrowse}>
        <Store className="w-4 h-4" /> Continue shopping
      </FlopramButton>
    </div>
  ) : error && !cart ? (
    <div className="px-5 py-4">
      <div className="rounded-2xl bg-danger-dim border border-danger/25 px-4 py-4 text-center">
        <p className="text-body-sm text-ink-primary">{error}</p>
        <FlopramButton variant="secondary" size="sm" className="mt-3" onClick={() => { setLoading(true); setError(null); load().finally(() => setLoading(false)); }}>
          Retry
        </FlopramButton>
      </div>
    </div>
  ) : !cart || cart.lineCount === 0 ? (
    <div className="flex flex-col items-center text-center px-6 py-12">
      <span className="w-16 h-16 rounded-full bg-surface border border-line-subtle flex items-center justify-center mb-3">
        <ShoppingBag className="w-7 h-7 text-ink-faint" />
      </span>
      <p className="text-h4 text-ink-primary">Your cart is empty.</p>
      <p className="text-body-sm text-ink-tertiary mt-1 max-w-[260px]">
        Browse a business catalog and add things you are considering.
      </p>
      <FlopramButton variant="secondary" size="sm" className="mt-4" onClick={onBrowse}>
        <Store className="w-4 h-4" /> Continue browsing
      </FlopramButton>
    </div>
  ) : (
    <div className="flex flex-col gap-4 px-5 py-4">
      {error && (
        <p className="rounded-xl bg-danger-dim border border-danger/25 px-3 py-2 text-caption text-ink-primary text-center" role="alert">
          {error}
        </p>
      )}
      {cart.groups.map((group) => {
        const ownerName = group.owner.businessName || group.owner.username || "Business";
        return (
          <section key={group.owner.userId} aria-label={`Items from ${ownerName}`}>
            <div className="flex items-center gap-2.5 mb-2">
              <FlopramAvatar username={ownerName} src={group.owner.avatar || undefined} size="sm" showStatus={false} />
              <span className="flex-1 min-w-0 flex items-center gap-1.5 text-body-sm font-semibold text-ink-primary truncate">
                <span className="truncate">{ownerName}</span>
                {group.owner.isVerified && <VerifiedBadge size={13} />}
              </span>
              {onChat && (
                <button
                  onClick={() =>
                    onChat({ id: group.owner.userId, username: group.owner.username || ownerName, avatar: group.owner.avatar })
                  }
                  aria-label={`Chat with ${ownerName} about these items`}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-surface border border-line-subtle text-caption font-semibold text-ink-secondary hover:text-ink-primary active:scale-95 transition-all flex-shrink-0"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> Chat
                </button>
              )}
            </div>
            <div className="rounded-2xl bg-surface border border-line-subtle overflow-hidden">
              {group.lines.map((line, i) => (
                <div
                  key={line.id}
                  className={`flex items-center gap-3 px-3.5 py-3 ${i > 0 ? "border-t border-white/[0.05]" : ""}`}
                >
                  {line.imageUrl ? (
                    <img
                      src={resolveMediaUrl(line.imageUrl)}
                      alt=""
                      loading="lazy"
                      className="w-12 h-12 rounded-xl object-cover border border-line-subtle flex-shrink-0"
                    />
                  ) : (
                    <span aria-hidden className="w-12 h-12 rounded-xl bg-surface border border-line-subtle flex items-center justify-center text-caption font-bold text-ink-faint flex-shrink-0">
                      {line.kind === "SERVICE" ? "SE" : "PR"}
                    </span>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-body-sm font-semibold text-ink-primary truncate">{line.name}</p>
                    {line.available ? (
                      <p className="text-caption text-ink-tertiary mt-0.5 tabular-nums">
                        {formatCatalogPrice(line) || "Price on request"}
                      </p>
                    ) : (
                      <p className="text-caption font-semibold text-warning mt-0.5">Unavailable</p>
                    )}
                  </div>
                  {line.available ? (
                    <Stepper
                      itemName={line.name}
                      quantity={line.quantity}
                      disabled={busyLine === line.id}
                      onChange={(next) => mutate(line.id, () => cartApi.update(line.id, next))}
                    />
                  ) : (
                    <span className="text-caption text-ink-faint flex-shrink-0">No longer listed</span>
                  )}
                  <button
                    onClick={() => mutate(line.id, () => cartApi.remove(line.id))}
                    disabled={busyLine === line.id}
                    aria-label={`Remove ${line.name} from cart`}
                    className="w-10 h-10 rounded-full bg-surface border border-line-subtle flex items-center justify-center text-ink-faint hover:text-red-400 active:scale-95 transition-all disabled:opacity-40 flex-shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        );
      })}

      <div className="rounded-2xl bg-surface-elevated border border-line-strong p-4">
        <div className="flex items-baseline justify-between">
          <span className="text-body-sm text-ink-secondary">Estimated subtotal</span>
          {subtotalLine(cart.subtotal)}
        </div>
        <p className="text-caption text-ink-faint mt-1">
          Display estimate only — nothing is reserved or charged.
        </p>
        <div className="mt-3">
          <label htmlFor="cart-note" className="block text-caption font-medium text-ink-tertiary mb-1.5">
            Note for the business <span className="text-ink-faint">(optional)</span>
          </label>
          <textarea
            id="cart-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Please call when ready"
            rows={2}
            maxLength={500}
            className="w-full px-3.5 py-2.5 bg-white/[0.05] text-white rounded-xl border border-white/10 focus:outline-none focus:border-cyan-300/50 transition-colors placeholder:text-white/25 text-sm resize-none"
          />
        </div>
        {placeError && (
          <p className="mt-2.5 rounded-xl bg-danger-dim border border-danger/25 px-3 py-2 text-caption text-ink-primary text-center" role="alert">
            {placeError}
          </p>
        )}
        <div className="flex flex-col gap-2 mt-3">
          <FlopramButton variant="primary" fullWidth disabled={placing} onClick={handlePlaceOrder}>
            {placing ? "Placing order…" : "Place order"}
          </FlopramButton>
          <p className="text-center text-caption text-ink-faint -mt-1">
            Creates the order only — payment will be added in a later stage.
          </p>
          <FlopramButton variant="secondary" fullWidth onClick={onBrowse}>
            <Store className="w-4 h-4" /> Continue shopping
          </FlopramButton>
        </div>
        <button
          onClick={handleClear}
          disabled={clearing}
          className="w-full mt-2 min-h-[40px] text-caption text-ink-tertiary hover:text-red-400 disabled:opacity-40 transition-colors"
        >
          {clearing ? "Clearing…" : "Clear cart"}
        </button>
      </div>
    </div>
  );

  if (isMobile) {
    return (
      <div className="fixed inset-0 z-50 bg-background-primary flex flex-col animate-slide-in-right">
        <div className="safe-area-top flex-shrink-0" />
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-line-subtle flex-shrink-0">
          <button
            onClick={onBack}
            aria-label="Back"
            className="w-10 h-10 rounded-full bg-surface border border-line-subtle flex items-center justify-center text-ink-secondary hover:text-ink-primary active:scale-95 transition-all"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="text-body font-semibold text-ink-primary">Your cart</span>
          {cart && cart.itemCount > 0 && (
            <span className="ml-1 min-w-[22px] h-[22px] px-1.5 rounded-full bg-brand-500 text-white text-[11px] font-bold items-center justify-center inline-flex" aria-label={`${cart.itemCount} items`}>
              {cart.itemCount > 99 ? "99+" : cart.itemCount}
            </span>
          )}
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">{body}</div>
        <div className="safe-area-bottom flex-shrink-0" />
      </div>
    );
  }

  return (
    <Modal title="Your cart" subtitle="Items you are considering" onClose={onBack} size="md">
      <div className="max-h-[65vh] overflow-y-auto overscroll-contain">{body}</div>
    </Modal>
  );
}
