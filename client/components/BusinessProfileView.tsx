"use client";

import { MapPin, Clock, Globe, Tag, MessageCircle, ChevronLeft } from "lucide-react";
import type { BusinessPublic } from "@/lib/types";
import { useDeviceContext } from "@/context/DeviceContext";
import FlopramAvatar from "@/components/ui/FlopramAvatar";
import FlopramButton from "@/components/ui/FlopramButton";
import Modal from "@/components/ui/Modal";
import VerifiedBadge from "@/components/VerifiedBadge";

interface BusinessProfileViewProps {
  business: BusinessPublic;
  /** Open a normal Flopram conversation with the business owner.
   *  Absent in owner preview mode (chatting with yourself is nonsense). */
  onChat?: (owner: { id: string; username: string; avatar: string | null }) => void;
  onBack: () => void;
  chatting?: boolean;
  /** Shown only when the viewer owns this business. */
  isOwner?: boolean;
  onManage?: () => void;
}

function MetaRow({ Icon, label, value }: { Icon: typeof MapPin; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <span className="w-9 h-9 rounded-xl bg-surface border border-line-subtle flex items-center justify-center flex-shrink-0">
        <Icon className="w-4 h-4 text-ink-tertiary" />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-micro text-ink-faint font-medium tracking-[0.14em] uppercase">
          {label}
        </span>
        <span className="block text-body text-ink-primary truncate">{value}</span>
      </span>
    </div>
  );
}

/**
 * Public business profile: identity → description → metadata →
 * one real action (Chat). Only persisted fields are shown; nothing
 * here is fake — unavailable actions are absent, not disabled.
 */
export default function BusinessProfileView({ business, onChat, onBack, chatting, isOwner, onManage }: BusinessProfileViewProps) {
  const { isMobile } = useDeviceContext();
  const name = business.businessName || business.username || "Business";

  const body = (
    <div className="flex flex-col">
      {/* Identity */}
      <div className="flex flex-col items-center text-center px-6 pt-6 pb-4">
        <FlopramAvatar username={name} src={business.avatar || undefined} size="xl" showStatus={false} />
        <h2 className="text-h1 text-ink-primary mt-3 flex items-center gap-1.5">
          <span className="truncate">{name}</span>
          {business.isVerified && <VerifiedBadge size={16} />}
        </h2>
        {business.username && (
          <p className="text-body-sm text-ink-tertiary mt-0.5">@{business.username}</p>
        )}
        {business.category && (
          <span className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-surface border border-line-subtle px-3 py-1 text-caption text-ink-secondary">
            <Tag className="w-3 h-3" />
            {business.category}
          </span>
        )}
      </div>

      {business.description && (
        <p className="px-6 pb-2 text-body text-ink-secondary leading-relaxed text-center">
          {business.description}
        </p>
      )}

      {/* Metadata — only fields the business actually filled in */}
      {(business.address || business.hours || business.website) && (
        <div className="mx-4 mt-3 rounded-2xl bg-surface border border-line-subtle overflow-hidden divide-y divide-white/[0.05]">
          {business.address && <MetaRow Icon={MapPin} label="Address" value={business.address} />}
          {business.hours && <MetaRow Icon={Clock} label="Hours" value={business.hours} />}
          {business.website && <MetaRow Icon={Globe} label="Website" value={business.website} />}
        </div>
      )}

      {/* Actions: customers chat; owners manage. Preview shows neither. */}
      <div className="px-6 py-5 flex flex-col gap-2.5">
        {onChat && (
          <>
            <FlopramButton
              variant="primary"
              fullWidth
              disabled={chatting}
              onClick={() =>
                onChat({
                  id: business.userId,
                  username: business.username || name,
                  avatar: business.avatar,
                })
              }
            >
              <MessageCircle className="w-4 h-4" />
              {chatting ? "Opening chat…" : `Chat with ${name}`}
            </FlopramButton>
            <p className="text-center text-caption text-ink-faint">
              Opens a regular Flopram conversation with this business.
            </p>
          </>
        )}
        {isOwner && onManage && (
          <FlopramButton variant="secondary" fullWidth onClick={onManage}>
            Manage this business
          </FlopramButton>
        )}
        {!onChat && !isOwner && (
          <p className="text-center text-caption text-ink-faint">
            Preview — this is how customers see your business.
          </p>
        )}
      </div>
    </div>
  );

  if (isMobile) {
    return (
      <div className="fixed inset-0 z-50 bg-background-primary overflow-y-auto overscroll-contain animate-slide-in-right">
        <div className="safe-area-top flex-shrink-0" />
        <div className="sticky top-0 z-10 flex items-center gap-2 px-4 py-2.5 bg-background-primary/90 backdrop-blur-xl border-b border-line-subtle">
          <button
            onClick={onBack}
            aria-label="Back"
            className="w-10 h-10 rounded-full bg-surface border border-line-subtle flex items-center justify-center text-ink-secondary hover:text-ink-primary active:scale-95 transition-all"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="text-body font-semibold text-ink-primary truncate">Business</span>
        </div>
        {body}
        <div className="safe-area-bottom" />
      </div>
    );
  }

  return (
    <Modal title={name} subtitle={business.category || "Business"} onClose={onBack}>
      {body}
    </Modal>
  );
}
