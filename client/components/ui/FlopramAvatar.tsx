"use client";

interface FlopramAvatarProps {
  username?: string | null;
  src?: string | null;
  online?: boolean | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl" | "hero";
  ring?: boolean;
  showStatus?: boolean;
}

const SIZES = {
  xs: "w-6 h-6 text-[10px]",
  sm: "w-8 h-8 text-xs",
  md: "w-11 h-11 text-sm",
  lg: "w-16 h-16 text-xl",
  xl: "w-24 h-24 text-3xl",
  hero: "w-36 h-36 text-5xl",
} as const;

const DOTS = {
  xs: "w-1.5 h-1.5 border",
  sm: "w-2 h-2 border",
  md: "w-3 h-3 border-2",
  lg: "w-3.5 h-3.5 border-2",
  xl: "w-4 h-4 border-4",
  hero: "w-5 h-5 border-4",
} as const;

/**
 * Canonical avatar: photo or initial, optional emerald status ring and
 * online dot. One size scale (4pt-based) for the whole app.
 */
export default function FlopramAvatar({
  username,
  src,
  online = null,
  size = "md",
  ring = false,
  showStatus = true,
}: FlopramAvatarProps) {
  return (
    <span className="relative inline-flex flex-shrink-0">
      <span
        className={`${SIZES[size]} rounded-full flex items-center justify-center font-bold text-white overflow-hidden bg-gradient-to-br from-brand-500 to-accent-violet border border-white/10 shadow-card ${
          ring ? "ring-2 ring-emerald-500 ring-offset-2 ring-offset-ink-950" : ""
        }`}
      >
        {src ? (
          <img src={src} alt="" className="w-full h-full object-cover" loading="lazy" />
        ) : (
          (username || "?").charAt(0).toUpperCase()
        )}
      </span>
      {showStatus && online !== null && (
        <span
          aria-hidden
          className={`absolute bottom-0 right-0 ${DOTS[size]} rounded-full border-ink-950 ${
            online ? "bg-emerald-500" : "bg-white/20"
          }`}
        />
      )}
    </span>
  );
}
