"use client";

import { useState } from "react";
import { ChevronLeft, MessageCircle, ShoppingBag, Check, CalendarClock } from "lucide-react";
import type { BusinessPublic, CatalogItem } from "@/lib/types";
import { formatDuration } from "@/lib/types";
import { cartApi } from "@/lib/api";
import { friendlyError } from "@/lib/friendlyError";
import { useDeviceContext } from "@/context/DeviceContext";
import FlopramAvatar from "@/components/ui/FlopramAvatar";
import FlopramButton from "@/components/ui/FlopramButton";
import Modal from "@/components/ui/Modal";
import VerifiedBadge from "@/components/VerifiedBadge";
import BookServiceSheet from "@/components/BookServiceSheet";
import { ItemImage, PriceLine } from "@/components/CatalogView";

interface CatalogItemDetailProps {
  business: BusinessPublic;
  item: CatalogItem;
  onBack: () => void;
  /** Start (or reuse) the business DM with an editable inquiry draft. */
  onChatWithItem: (itemName: string) => void;
  /** Plain chat fallback when drafts are unavailable. */
  onChat: () => void;
}

/**
 * Single offering: media, identity, honest price, and one real action —
 * discussing the item in a normal conversation. No cart, no purchase.
 */
export default function CatalogItemDetail({ business, item, onBack, onChatWithItem, onChat }: CatalogItemDetailProps) {
  const { isMobile } = useDeviceContext();
  const name = business.businessName || business.username || "Business";
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [bookingOpen, setBookingOpen] = useState(false);

  const handleAdd = async () => {
    if (adding) return;
    setAdding(true);
    setAddError(null);
    try {
      await cartApi.add(item.id, 1);
      setAdded(true);
      window.setTimeout(() => setAdded(false), 2500);
    } catch (err: any) {
      setAddError(friendlyError(err, "Could not add to cart. Try again."));
    } finally {
      setAdding(false);
    }
  };

  const body = (
    <div className="flex flex-col">
      <div className="px-5 pt-4">
        <ItemImage item={item} size="lg" />
      </div>
      <div className="px-6 pt-4 pb-2">
        <span className="inline-flex items-center rounded-full bg-surface border border-line-subtle px-2.5 py-1 text-micro font-semibold tracking-[0.12em] uppercase text-ink-tertiary">
          {item.kind === "SERVICE" ? "Service" : "Product"}
        </span>
        <h2 className="text-h1 text-ink-primary mt-2">{item.name}</h2>
        <div className="mt-1.5">
          <PriceLine item={item} />
        </div>
        {formatDuration(item.durationMinutes) && (
          <p className="text-body-sm text-ink-tertiary mt-1">
            {formatDuration(item.durationMinutes)} · by appointment
          </p>
        )}
        {item.description && (
          <p className="text-body text-ink-secondary leading-relaxed mt-2 whitespace-pre-wrap break-words">
            {item.description}
          </p>
        )}
        {item.category && (
          <p className="text-body-sm text-ink-tertiary mt-2">In {item.category.name}</p>
        )}
      </div>

      <div className="mx-4 mt-2 rounded-2xl bg-surface border border-line-subtle px-4 py-3 flex items-center gap-3">
        <FlopramAvatar username={name} src={business.avatar || undefined} size="sm" showStatus={false} />
        <span className="flex-1 min-w-0">
          <span className="flex items-center gap-1.5 text-body-sm font-semibold text-ink-primary truncate">
            <span className="truncate">{name}</span>
            {business.isVerified && <VerifiedBadge size={13} />}
          </span>
          <span className="block text-caption text-ink-faint">Sold and answered by this business</span>
        </span>
      </div>

      <div className="px-6 py-5 flex flex-col gap-2.5">
        {item.bookable && (
          <FlopramButton variant="accent" fullWidth onClick={() => setBookingOpen(true)}>
            <CalendarClock className="w-4 h-4" />
            Book this service
          </FlopramButton>
        )}
        <FlopramButton variant="primary" fullWidth disabled={adding} onClick={handleAdd}>
          {added ? <Check className="w-4 h-4" /> : <ShoppingBag className="w-4 h-4" />}
          {adding ? "Adding…" : added ? "Added to cart" : "Add to cart"}
        </FlopramButton>
        {addError && (
          <p className="text-center text-caption text-red-400" role="alert">{addError}</p>
        )}
        <FlopramButton variant="secondary" fullWidth onClick={() => onChatWithItem(item.name)}>
          <MessageCircle className="w-4 h-4" />
          Chat about this {item.kind === "SERVICE" ? "service" : "product"}
        </FlopramButton>
        <FlopramButton variant="ghost" fullWidth onClick={onChat}>
          Just start chatting
        </FlopramButton>
        <p className="text-center text-caption text-ink-faint">
          Questions go to the business as a normal message. Nothing is purchased here.
        </p>
      </div>
      {bookingOpen && (
        <BookServiceSheet
          business={business}
          item={item}
          onClose={() => setBookingOpen(false)}
          onBooked={() => setBookingOpen(false)}
        />
      )}
    </div>
  );

  if (isMobile) {
    return (
      <div className="fixed inset-0 z-50 bg-background-primary flex flex-col animate-slide-in-right">
        <div className="safe-area-top flex-shrink-0" />
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-line-subtle flex-shrink-0">
          <button
            onClick={onBack}
            aria-label="Back to catalog"
            className="w-10 h-10 rounded-full bg-surface border border-line-subtle flex items-center justify-center text-ink-secondary hover:text-ink-primary active:scale-95 transition-all"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="text-body font-semibold text-ink-primary truncate">{item.name}</span>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">{body}</div>
        <div className="safe-area-bottom flex-shrink-0" />
      </div>
    );
  }

  return (
    <Modal title={item.name} subtitle={name} onClose={onBack} size="md">
      <div className="max-h-[70vh] overflow-y-auto overscroll-contain">{body}</div>
    </Modal>
  );
}
