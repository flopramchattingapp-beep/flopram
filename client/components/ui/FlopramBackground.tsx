"use client";

import type { ReactNode } from "react";

interface FlopramBackgroundProps {
  children: ReactNode;
  /** Full atmospheric treatment vs a quieter wash for dense screens. */
  variant?: "default" | "subtle" | "universe";
  /** Film-grain overlay for depth. */
  noise?: boolean;
  /** Edge darkening that focuses the center. */
  vignette?: boolean;
  /**
   * Fill mode for app shells: the canvas becomes a flex column that fills
   * its parent, and content gets definite height (flex children resolve
   * reliably on strict mobile WebViews, unlike percent heights).
   */
  fill?: boolean;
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
  fill = false,
  className = "",
}: FlopramBackgroundProps) {
  const layers = [
    variant === "universe"
      ? "flopram-universe flopram-universe-noise"
      : variant === "default"
        ? "flopram-bg"
        : "flopram-bg-subtle",
    variant === "universe" ? "" : noise ? "flopram-noise" : "",
    vignette && variant !== "universe" ? "flopram-vignette" : "",
  ]
    .filter(Boolean)
    .join(" ");

  if (fill) {
    return (
      <div className={`relative w-full overflow-hidden flex-1 min-h-0 min-w-0 flex flex-col ${layers} ${className}`}>
        <div className="relative z-10 flex-1 min-h-0 min-w-0 flex flex-col">{children}</div>
      </div>
    );
  }

  return (
    <div className={`relative min-h-full w-full overflow-hidden ${layers} ${className}`}>
      <div className="relative z-10 min-h-full w-full">{children}</div>
    </div>
  );
}
