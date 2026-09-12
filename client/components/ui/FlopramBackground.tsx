"use client";

import type { ReactNode } from "react";

interface FlopramBackgroundProps {
  children: ReactNode;
  /** Full atmospheric treatment vs a quieter wash for dense screens. */
  variant?: "default" | "subtle";
  /** Film-grain overlay for depth. */
  noise?: boolean;
  /** Edge darkening that focuses the center. */
  vignette?: boolean;
  className?: string;
}

/**
 * The FLOPRAM canvas: deep navy/black atmosphere with aurora washes —
 * never flat black. Wrap every screen in this instead of bg-black.
 */
export default function FlopramBackground({
  children,
  variant = "default",
  noise = true,
  vignette = true,
  className = "",
}: FlopramBackgroundProps) {
  const layers = [
    variant === "default" ? "flopram-bg" : "flopram-bg-subtle",
    noise ? "flopram-noise" : "",
    vignette ? "flopram-vignette" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={`relative min-h-full w-full overflow-hidden ${layers} ${className}`}>
      <div className="relative z-10 min-h-full w-full">{children}</div>
    </div>
  );
}
