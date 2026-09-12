"use client";

interface DividerProps {
  /** Horizontal rule (default) or vertical bar. */
  direction?: "horizontal" | "vertical";
  /** Centered micro-label, e.g. section names or dates. */
  label?: string;
  className?: string;
}

/**
 * Hairline separators. One color, one weight, optional centered label —
 * replaces the dozen ad-hoc border divs across screens.
 */
export default function Divider({ direction = "horizontal", label, className = "" }: DividerProps) {
  if (direction === "vertical") {
    return <span aria-hidden className={`w-px self-stretch bg-white/[0.08] ${className}`} />;
  }
  if (!label) {
    return <hr aria-hidden className={`border-0 h-px bg-white/[0.06] ${className}`} />;
  }
  return (
    <div className={`flex items-center gap-3 ${className}`} role="separator">
      <span aria-hidden className="flex-1 h-px bg-white/[0.06]" />
      <span className="text-[11px] font-medium uppercase tracking-wider text-white/30">{label}</span>
      <span aria-hidden className="flex-1 h-px bg-white/[0.06]" />
    </div>
  );
}
