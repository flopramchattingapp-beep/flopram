"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Minus,
  Plus,
  Trash2,
  ShoppingBag,
  ChevronLeft,
  MessageCircle,
  Store,
} from "lucide-react";
import type { CartDto } from "@/lib/types";
import { formatCatalogPrice } from "@/lib/types";
import { cartApi } from "@/lib/api";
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
          Display estimate only — nothing is reserved or charged. Checkout arrives in a later stage.
        </p>
        <div className="flex flex-col gap-2 mt-3">
          <FlopramButton variant="secondary" fullWidth onClick={onBrowse}>
            <Store className="w-4 h-4" /> Continue shopping
          </FlopramButton>
          <FlopramButton variant="primary" fullWidth disabled aria-disabled="true" onClick={() => {}}>
            Proceed to checkout
          </FlopramButton>
          <p className="text-center text-caption text-ink-faint -mt-1">
            Checkout is not available yet — your cart is just a shortlist.
          </p>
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
