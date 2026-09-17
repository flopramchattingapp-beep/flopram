"use client";

import { useState } from "react";
import { Package, Briefcase, ChevronLeft, Store, ShoppingBag } from "lucide-react";
import type { CatalogBundle, CatalogItem } from "@/lib/types";
import { formatCatalogPrice } from "@/lib/types";
import { useDeviceContext } from "@/context/DeviceContext";
import FlopramAvatar from "@/components/ui/FlopramAvatar";
import FlopramButton from "@/components/ui/FlopramButton";
import FilterChip from "@/components/ui/FilterChip";
import Modal from "@/components/ui/Modal";
import { resolveMediaUrl } from "@/lib/media";
import SafeImage from "@/components/ui/SafeImage";

export function ItemImage({
  item,
  size,
}: {
  item: Pick<CatalogItem, "name" | "imageUrl" | "kind">;
  size: "md" | "lg";
}) {
  const src = item.imageUrl ? resolveMediaUrl(item.imageUrl) : null;
  const cls = size === "lg" ? "w-full aspect-[16/10]" : "w-16 h-16";
  const Icon = item.kind === "SERVICE" ? Briefcase : Package;
  const iconFallback = (
    <Icon className={size === "lg" ? "w-10 h-10 text-ink-faint" : "w-6 h-6 text-ink-faint"} />
  );
  if (src) {
    return (
      <SafeImage
        src={src}
        alt={item.name}
        className={`${cls} rounded-2xl border border-line-subtle bg-surface flex-shrink-0`}
        imgClassName="w-full h-full object-cover rounded-2xl"
        fallback={iconFallback}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={`${cls} rounded-2xl bg-surface border border-line-subtle flex items-center justify-center flex-shrink-0`}
    >
      {iconFallback}
    </span>
  );
}

export function PriceLine({ item }: { item: Pick<CatalogItem, "price" | "currency"> }) {
  const line = formatCatalogPrice(item);
  if (line) {
    return <span className="text-body-sm font-semibold text-ink-primary tabular-nums">{line}</span>;
  }
  return <span className="text-body-sm text-ink-tertiary">Price on request</span>;
}

function KindChip({ kind }: { kind: CatalogItem["kind"] }) {
  return (
    <span className="inline-flex items-center rounded-full bg-surface border border-line-subtle px-2 py-0.5 text-micro font-semibold tracking-[0.12em] uppercase text-ink-tertiary">
      {kind === "SERVICE" ? "Service" : "Product"}
    </span>
  );
}

interface CatalogViewProps {
  bundle: CatalogBundle;
  onBack: () => void;
  onSelectItem: (item: CatalogItem) => void;
  onOpenCart: () => void;
}

/**
 * Public catalog: category filter + calm item list. Display-only —
 * every action leads to conversation, never to purchase.
 */
export default function CatalogView({ bundle, onBack, onSelectItem, onOpenCart }: CatalogViewProps) {
  const { isMobile } = useDeviceContext();
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const name = bundle.business.businessName || bundle.business.username || "Business";

  const visible = categoryId ? bundle.items.filter((i) => i.category?.id === categoryId) : bundle.items;

  const body = (
    <div className="flex flex-col gap-3 px-5 py-4">
      <div className="flex items-center gap-3">
        <FlopramAvatar username={name} src={bundle.business.avatar || undefined} size="md" showStatus={false} />
        <div className="min-w-0">
          <p className="text-body font-semibold text-ink-primary truncate">{name}</p>
          <p className="text-body-sm text-ink-tertiary">
            {bundle.items.length === 1 ? "1 offering" : `${bundle.items.length} offerings`}
          </p>
        </div>
      </div>

      {bundle.categories.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1" aria-label="Filter by category">
          <FilterChip selected={!categoryId} onClick={() => setCategoryId(null)}>
            All
          </FilterChip>
          {bundle.categories.map((c) => (
            <FilterChip key={c.id} selected={categoryId === c.id} onClick={() => setCategoryId(categoryId === c.id ? null : c.id)}>
              {c.name}
            </FilterChip>
          ))}
        </div>
      )}

      {visible.length === 0 ? (
        <div className="flex flex-col items-center text-center px-6 py-10">
          <span className="w-16 h-16 rounded-full bg-surface border border-line-subtle flex items-center justify-center mb-3">
            <Store className="w-7 h-7 text-ink-faint" />
          </span>
          {bundle.items.length === 0 ? (
            <>
              <p className="text-h4 text-ink-primary">No products or services listed yet.</p>
              <p className="text-body-sm text-ink-tertiary mt-1">Check back later for new offerings.</p>
            </>
          ) : (
            <>
              <p className="text-h4 text-ink-primary">Nothing in this category yet</p>
              <p className="text-body-sm text-ink-tertiary mt-1">Try another category.</p>
            </>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {visible.map((item) => {
            const price = formatCatalogPrice(item);
            return (
              <button
                key={item.id}
                onClick={() => onSelectItem(item)}
                aria-label={`View ${item.name}`}
                className="w-full flex items-center gap-3 p-3 rounded-2xl bg-surface border border-line-subtle active:scale-[0.99] transition-transform text-left min-h-[76px]"
              >
                <ItemImage item={item} size="md" />
                <span className="flex-1 min-w-0">
                  <span className="flex items-center gap-2">
                    <span className="text-body font-semibold text-ink-primary truncate">{item.name}</span>
                  </span>
                  <span className="block text-body-sm text-ink-tertiary truncate mt-0.5">
                    {item.description || item.category?.name || (item.kind === "SERVICE" ? "Service" : "Product")}
                  </span>
                  <span className="flex items-center gap-2 mt-1">
                    <KindChip kind={item.kind} />
                    <PriceLine item={item} />
                    {price === null && item.category && (
                      <span className="text-caption text-ink-faint truncate">{item.category.name}</span>
                    )}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  const cartButton = (
    <button
      onClick={onOpenCart}
      aria-label="Open your cart"
      className="w-10 h-10 rounded-full bg-surface border border-line-subtle flex items-center justify-center text-ink-secondary hover:text-ink-primary active:scale-95 transition-all flex-shrink-0"
    >
      <ShoppingBag className="w-5 h-5" />
    </button>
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
          <span className="flex-1 min-w-0 text-body font-semibold text-ink-primary truncate">Catalog</span>
          {cartButton}
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">{body}</div>
        <div className="safe-area-bottom flex-shrink-0" />
      </div>
    );
  }

  return (
    <Modal title="Catalog" subtitle={name} onClose={onBack} size="md">
      <div className="max-h-[60vh] overflow-y-auto overscroll-contain">{body}</div>
      <div className="px-5 pb-5 flex items-center gap-2">
        <div className="flex-1">
          <FlopramButton variant="secondary" fullWidth onClick={onBack}>
            Back to profile
          </FlopramButton>
        </div>
        {cartButton}
      </div>
    </Modal>
  );
}
