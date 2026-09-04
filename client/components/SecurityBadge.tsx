"use client";

import { Lock, LockOpen, ShieldCheck } from "lucide-react";

interface SecurityBadgeProps {
  encrypted: boolean;
  verified?: boolean;
  compact?: boolean;
  onClick?: () => void;
}

/**
 * Reusable encryption status badge. Shows lock state at a glance;
 * used in chat headers and anywhere security state matters.
 */
export default function SecurityBadge({ encrypted, verified = false, compact = false, onClick }: SecurityBadgeProps) {
  const content = (
    <>
      {encrypted ? <Lock className={compact ? "w-3 h-3" : "w-4 h-4"} /> : <LockOpen className={compact ? "w-3 h-3" : "w-4 h-4"} />}
      {!compact && <span>{encrypted ? "Encrypted" : "Not encrypted"}</span>}
      {encrypted && verified && <ShieldCheck className={compact ? "w-3 h-3" : "w-4 h-4"} />}
    </>
  );
  const cls = `inline-flex items-center gap-1.5 rounded-full border font-medium transition-colors ${
    compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-[11px]"
  } ${
    encrypted
      ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
      : "bg-white/[0.06] border-white/10 text-white/40"
  }`;
  if (onClick) {
    return (
      <button onClick={onClick} aria-label={encrypted ? "End-to-end encrypted" : "Enable encryption"} title={encrypted ? "End-to-end encrypted" : "Enable encryption"} className={`${cls} hover:scale-[1.03] active:scale-[0.97]`}>
        {content}
      </button>
    );
  }
  return <span className={cls}>{content}</span>;
}
