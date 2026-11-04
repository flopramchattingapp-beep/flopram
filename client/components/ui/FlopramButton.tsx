"use client";

import { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "accent" | "secondary" | "ghost" | "danger" | "success";
type Size = "sm" | "md" | "lg";

interface FlopramButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  fullWidth?: boolean;
  children: ReactNode;
}

const SIZES: Record<Size, string> = {
  sm: "px-4 py-2 text-[13px] min-h-[36px]",
  md: "px-5 py-2.5 text-sm min-h-[44px]",
  lg: "px-6 py-3 text-[15px] min-h-[52px]",
};

const VARIANTS: Record<Variant, string> = {
  primary:
    "bg-white text-black font-semibold hover:bg-white/90 shadow-card active:scale-[0.98]",
  accent:
    "bg-gradient-to-br from-emerald-400 to-emerald-600 text-white font-semibold shadow-glow-emerald-soft hover:brightness-110 active:scale-[0.98]",
  secondary:
    "bg-white/[0.06] border border-white/10 text-ink-primary hover:bg-white/10 active:scale-[0.98]",
  ghost: "bg-transparent text-white/70 hover:text-ink-primary hover:bg-white/[0.06] active:scale-[0.98]",
  danger:
    "bg-red-500/15 border border-red-500/25 text-red-400 hover:bg-red-500/25 active:scale-[0.98]",
  success:
    "bg-emerald-500/15 border border-emerald-500/25 text-emerald-300 hover:bg-emerald-500/25 active:scale-[0.98]",
};

/**
 * Every tappable action in FLOPRAM. One radius (pill), one motion
 * language, one disabled treatment — no ad-hoc button styles on screens.
 */
export default function FlopramButton({
  variant = "primary",
  size = "md",
  loading = false,
  fullWidth = false,
  className = "",
  disabled,
  children,
  ...rest
}: FlopramButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={`rounded-full inline-flex items-center justify-center gap-2 transition-all flopram-focus disabled:opacity-50 disabled:pointer-events-none ${SIZES[size]} ${VARIANTS[variant]} ${
        fullWidth ? "w-full" : ""
      } ${className}`}
      {...rest}
    >
      {loading && (
        <span
          aria-hidden
          className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin"
        />
      )}
      {children}
    </button>
  );
}
