"use client";

import { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "ghost" | "solid" | "outline" | "danger-ghost";
type Size = "xs" | "sm" | "md" | "lg";

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  variant?: Variant;
  size?: Size;
  active?: boolean;
  children: ReactNode;
}

const SIZES: Record<Size, string> = {
  xs: "w-6 h-6",
  sm: "w-8 h-8",
  md: "w-9 h-9 md:w-8 md:h-8",
  lg: "w-10 h-10",
};

const VARIANTS: Record<Variant, string> = {
  ghost:
    "bg-white/[0.06] border border-white/10 text-white/60 hover:text-white hover:bg-white/10",
  solid: "bg-white text-black border border-white hover:bg-white/90 shadow-sm",
  outline:
    "bg-transparent border border-white/10 text-white/60 hover:text-white hover:bg-white/[0.06]",
  "danger-ghost":
    "bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/15",
};

/**
 * Real button component for every icon-only control.
 * Always renders a <button> with an accessible label — never a raw
 * <svg>, emoji glyph, or text character acting as a button.
 */
export default function IconButton({
  label,
  variant = "ghost",
  size = "md",
  active = false,
  className = "",
  children,
  ...rest
}: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`${SIZES[size]} rounded-full flex items-center justify-center transition-all hover:scale-[1.03] active:scale-[0.96] ${
        active ? "bg-white text-black border-white" : VARIANTS[variant]
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
