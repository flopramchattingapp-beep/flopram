"use client";

import { Info } from "lucide-react";

interface SecurityBadgeProps {
  /** Legacy local-encryption state only; this is not proof of E2EE. */
  encrypted: boolean;
  /** Retained for call-site compatibility; identity verification is not implemented. */
  verified?: boolean;
  compact?: boolean;
  onClick?: () => void;
}

/**
 * Honest legacy encryption status. This component deliberately does not
 * display a lock or claim end-to-end encryption until device-based E2EE
 * is implemented and independently verified across all clients.
 */
export default function SecurityBadge({ encrypted, compact = false, onClick }: SecurityBadgeProps) {
  const label = encrypted
    ? "Legacy local encryption — not end-to-end encrypted"
    : "End-to-end encryption is not available yet";
  const cls = `inline-flex items-center gap-1.5 rounded-full border font-medium transition-colors ${
    compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-[11px]"
  } bg-amber-500/10 border-amber-500/20 text-amber-300`;
  const content = (
    <>
      <Info className={compact ? "w-3 h-3" : "w-4 h-4"} />
      {!compact && <span>{label}</span>}
    </>
  );
  if (onClick) {
    return (
      <button onClick={onClick} aria-label={label} title={label} className={`${cls} hover:scale-[1.03] active:scale-[0.97]`}>
        {content}
      </button>
    );
  }
  return <span className={cls} title={label} aria-label={label}>{content}</span>;
}
