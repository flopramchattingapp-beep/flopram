"use client";

import { useState, useEffect, useRef } from "react";
import { Store, ChevronLeft } from "lucide-react";
import type { BusinessPublic } from "@/lib/types";
import { launchApi } from "@/lib/api";
import { useDeviceContext } from "@/context/DeviceContext";
import SearchField from "@/components/ui/SearchField";
import FilterChip from "@/components/ui/FilterChip";
import FlopramAvatar from "@/components/ui/FlopramAvatar";
import FlopramButton from "@/components/ui/FlopramButton";
import Modal from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import VerifiedBadge from "@/components/VerifiedBadge";
import BusinessProfileView from "@/components/BusinessProfileView";

interface BusinessDiscoveryProps {
  onClose: () => void;
  /** Open a normal Flopram conversation with the business owner. */
  onChat: (owner: { id: string; username: string; avatar: string | null }) => void;
  /** Authenticated viewer id — enables the owner-only Manage action. */
  viewerId?: string | null;
  /** Open the authenticated management surface for the viewer's business. */
  onManage?: () => void;
  /** Open the business DM prefilled with an editable inquiry about an item. */
  onChatWithItem?: (owner: { id: string; username: string; avatar: string | null }, itemName: string) => void;
}

/**
 * Business discovery: search + category browse → public profile → chat.
 * Only persisted businesses appear; empty/error states are honest.
 * Rendered full-screen on phones, centered modal on desktop.
 */
export default function BusinessDiscovery({ onClose, onChat, viewerId, onManage, onChatWithItem }: BusinessDiscoveryProps) {
  const { isMobile } = useDeviceContext();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [results, setResults] = useState<BusinessPublic[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<BusinessPublic | null>(null);
  const [chatting, setChatting] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const timer = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    launchApi
      .getBusinessCategories()
      .then((list: any) => {
        if (Array.isArray(list)) setCategories(list);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    const q = query.trim();
    if (q.length === 0 && !category) {
      setResults(null);
      setError(null);
      setLoading(false);
      return;
    }
    if (q.length === 1 && !category) {
      setResults(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    timer.current = setTimeout(async () => {
      try {
        const data = await launchApi.searchBusinesses(q || undefined, category || undefined);
        setResults(Array.isArray(data) ? data : []);
      } catch (err: any) {
        setError(err?.message || "Could not search businesses. Try again.");
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [query, category, retryKey]);

  const handleChat = (owner: { id: string; username: string; avatar: string | null }) => {
    setChatting(true);
    try {
      onChat(owner);
    } finally {
      setChatting(false);
    }
  };

  const list = (
    <div className="flex flex-col gap-3 px-5 py-4">
      <SearchField
        value={query}
        onChange={setQuery}
        onClear={() => setQuery("")}
        placeholder="Search businesses…"
        aria-label="Search businesses"
      />
      {categories.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1" aria-label="Filter by category">
          <FilterChip selected={!category} onClick={() => setCategory(null)}>
            All
          </FilterChip>
          {categories.map((c) => (
            <FilterChip key={c} selected={category === c} onClick={() => setCategory(category === c ? null : c)}>
              {c}
            </FilterChip>
          ))}
        </div>
      )}

      {loading && (
        <div className="space-y-2 pt-1" aria-hidden>
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3 p-3 rounded-2xl bg-surface border border-line-subtle">
              <Skeleton className="w-11 h-11 rounded-full shrink-0" shimmer />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3 w-2/3 rounded-full" />
                <Skeleton className="h-2 w-1/3 rounded-full opacity-60" />
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && error && (
        <div className="rounded-2xl bg-danger-dim border border-danger/25 px-4 py-4 text-center">
          <p className="text-body-sm text-ink-primary">{error}</p>
          <FlopramButton variant="secondary" size="sm" className="mt-3" onClick={() => setRetryKey((k) => k + 1)}>
            Retry
          </FlopramButton>
        </div>
      )}

      {!loading && !error && results !== null && results.length === 0 && (
        <div className="flex flex-col items-center text-center px-6 py-10">
          <span className="w-16 h-16 rounded-full bg-surface border border-line-subtle flex items-center justify-center mb-3">
            <Store className="w-7 h-7 text-ink-faint" />
          </span>
          <p className="text-h4 text-ink-primary">No businesses found</p>
          <p className="text-body-sm text-ink-tertiary mt-1 max-w-[240px]">
            Try another name or category. New businesses appear here as owners set up profiles.
          </p>
        </div>
      )}

      {!loading && !error && results === null && (
        <div className="flex flex-col items-center text-center px-6 py-10">
          <span className="w-16 h-16 rounded-full bg-surface border border-line-subtle flex items-center justify-center mb-3">
            <Store className="w-7 h-7 text-ink-faint" />
          </span>
          <p className="text-h4 text-ink-primary">Discover businesses</p>
          <p className="text-body-sm text-ink-tertiary mt-1 max-w-[260px]">
            Search by name or browse a category, then open a profile to start chatting.
          </p>
        </div>
      )}

      {!loading && !error && results !== null && results.length > 0 && (
        <div className="rounded-2xl bg-surface border border-line-subtle overflow-hidden" role="group" aria-label="Businesses">
          {results.map((b, i) => {
            const name = b.businessName || b.username || "Business";
            return (
              <button
                key={b.userId}
                onClick={() => setSelected(b)}
                aria-label={`Open ${name}`}
                className={`w-full flex items-center gap-3 px-4 py-3 text-left active:bg-white/[0.05] transition-colors ${
                  i > 0 ? "border-t border-white/[0.05]" : ""
                }`}
              >
                <FlopramAvatar username={name} src={b.avatar || undefined} size="md" showStatus={false} />
                <span className="flex-1 min-w-0">
                  <span className="flex items-center gap-1.5 text-body font-semibold text-ink-primary truncate">
                    <span className="truncate">{name}</span>
                    {b.isVerified && <VerifiedBadge size={13} />}
                  </span>
                  <span className="block text-body-sm text-ink-tertiary truncate">
                    {b.category || (b.username ? `@${b.username}` : "Business")}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  const content = selected ? (
    <BusinessProfileView
      business={selected}
      onChat={!viewerId || selected.userId !== viewerId ? handleChat : undefined}
      onChatWithItem={onChatWithItem}
      onBack={() => setSelected(null)}
      chatting={chatting}
      isOwner={!!viewerId && selected.userId === viewerId}
      onManage={onManage}
    />
  ) : (
    list
  );

  // Profile view owns its own shell; only the list needs one here.
  if (selected) return <>{content}</>;

  if (isMobile) {
    return (
      <div className="fixed inset-0 z-50 bg-background-primary flex flex-col animate-slide-in-right">
        <div className="safe-area-top flex-shrink-0" />
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-line-subtle flex-shrink-0">
          <button
            onClick={onClose}
            aria-label="Close discovery"
            className="w-10 h-10 rounded-full bg-surface border border-line-subtle flex items-center justify-center text-ink-secondary hover:text-ink-primary active:scale-95 transition-all"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="text-body font-semibold text-ink-primary">Discover</span>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">{list}</div>
        <div className="safe-area-bottom flex-shrink-0" />
      </div>
    );
  }

  return (
    <Modal title="Discover businesses" subtitle="Search profiles, open one to chat" onClose={onClose} size="md">
      <div className="max-h-[60vh] overflow-y-auto overscroll-contain">{list}</div>
    </Modal>
  );
}
