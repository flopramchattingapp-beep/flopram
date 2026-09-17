"use client";

import { useState } from "react";
import { resolveMediaUrl } from "@/lib/media";

interface UserAvatarProps {
  username?: string | null;
  avatar?: string | null;
  online?: boolean | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  ring?: boolean;
  showStatus?: boolean;
}

const SIZES = {
  xs: "w-6 h-6 text-[10px]",
  sm: "w-8 h-8 text-xs",
  md: "w-11 h-11 text-sm",
  lg: "w-16 h-16 text-xl",
  xl: "w-24 h-24 text-3xl",
};

const DOTS = {
  xs: "w-1.5 h-1.5 border",
  sm: "w-2 h-2 border",
  md: "w-3 h-3 border-2",
  lg: "w-3.5 h-3.5 border-2",
  xl: "w-4 h-4 border-4",
};

/**
 * Reusable user avatar: initial fallback, optional online dot
 * and emerald status ring. Single source of truth for avatars.
 */
export default function UserAvatar({
  username,
  avatar,
  online = null,
  size = "md",
  ring = false,
  showStatus = true,
}: UserAvatarProps) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="relative inline-flex flex-shrink-0">
      <span
        className={`${SIZES[size]} rounded-full flex items-center justify-center font-bold text-white overflow-hidden bg-gradient-to-br from-brand-500 to-accent-violet border border-white/10 ${ring ? "ring-2 ring-emerald-500 ring-offset-2 ring-offset-ink-950" : ""}`}
      >
        {avatar && !broken ? (
          <img
            src={resolveMediaUrl(avatar)}
            alt=""
            className="w-full h-full object-cover"
            loading="lazy"
            onError={() => setBroken(true)}
          />
        ) : (
          (username || "?").charAt(0).toUpperCase()
        )}
      </span>
      {showStatus && online !== null && (
        <span
          className={`absolute bottom-0 right-0 ${DOTS[size]} rounded-full border-ink-950 ${online ? "bg-emerald-500" : "bg-white/20"}`}
        />
      )}
    </span>
  );
}
