"use client";

import { ButtonHTMLAttributes, ReactNode } from "react";

interface FilterChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
  dot?: boolean;
  children: ReactNode;
}

/**
 * Pill filter used in every filter row (chats, media, search).
 * Selected = white pill; idle = ghost pill; optional emerald dot.
 */
export default function FilterChip({ selected = false, dot = false, className = "", children, ...rest }: FilterChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-medium whitespace-nowrap transition-all active:scale-[0.98] flopram-focus ${
        selected
          ? "bg-white text-black border-white shadow-sm"
          : "bg-white/[0.04] border-white/[0.06] text-white/55 hover:bg-white/[0.08] hover:text-white"
      } ${className}`}
      {...rest}
    >
      {dot && <span className={`w-1.5 h-1.5 rounded-full ${selected ? "bg-emerald-600" : "bg-emerald-400"}`} aria-hidden />}
      {children}
    </button>
  );
}
