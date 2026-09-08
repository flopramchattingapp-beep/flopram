"use client";

import { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { resolveMediaUrl } from "@/lib/media";

interface ChatHeaderProps {
  title: string;
  avatarUrl?: string | null;
  avatarFallback?: string;
  avatarGradient?: string;
  online?: boolean | null;
  status: ReactNode;
  isApple: boolean;
  showBack: boolean;
  onBack?: () => void;
  onTitleTap: () => void;
  /** When set, the avatar becomes its own button (e.g. tap to view status). */
  onAvatarTap?: () => void;
  avatarRing?: boolean;
  /** Action buttons / menus rendered on the right (calls, search, overflow…). */
  children?: ReactNode;
}

/**
 * Reusable conversation header: back button, avatar + title + live
 * status line, and a slot for action controls. Used by 1:1, group
 * and channel conversations for a consistent top bar.
 */
export default function ChatHeader({
  title,
  avatarUrl,
  avatarFallback = "?",
  avatarGradient = "bg-gradient-to-br from-brand-500 to-accent-violet",
  online = null,
  status,
  isApple,
  showBack,
  onBack,
  onTitleTap,
  onAvatarTap,
  avatarRing = false,
  children,
}: ChatHeaderProps) {
  const avatar = (
    <div className="relative flex-shrink-0">
      <div
        className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold text-white overflow-hidden border border-white/10 shadow-sm shadow-glow-soft ${avatarGradient} ${avatarRing ? "ring-2 ring-emerald-500 ring-offset-2 ring-offset-[#050508]" : ""}`}
      >
        {avatarUrl ? (
          <img src={resolveMediaUrl(avatarUrl)} alt="" className="w-full h-full object-cover" />
        ) : (
          avatarFallback
        )}
      </div>
      {online !== null && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#050508] pointer-events-none ${online ? "bg-emerald-500" : "bg-white/20"}`}
        />
      )}
    </div>
  );
  return (
    <div
      className={`relative z-30 flex items-center justify-between px-3 sm:px-4 py-3 border-b border-white/[0.06] ${isApple ? "bg-[#050508]/60 backdrop-blur-2xl" : "bg-[#050508]/80 backdrop-blur-xl"}`}
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {showBack && onBack && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onBack();
            }}
            aria-label="Back to chats"
            className="md:hidden w-8 h-8 -ml-1 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/60"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}
        {onAvatarTap ? (
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={onAvatarTap}
              aria-label={avatarRing ? `View ${title} status updates` : `Open details for ${title}`}
              className="cursor-pointer bg-transparent border-none p-0 outline-none flex-shrink-0"
            >
              {avatar}
            </button>
            <button
              type="button"
              className="min-w-0 flex-1 cursor-pointer group text-left bg-transparent border-none p-0 outline-none"
              onClick={onTitleTap}
              aria-label={`Open details for ${title}`}
            >
              <h2 className="text-white font-medium text-[15px] leading-none truncate group-hover:text-white transition-colors">
                {title}
              </h2>
              <div className="text-xs mt-0.5 truncate">{status}</div>
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer group text-left bg-transparent border-none p-0 outline-none"
            onClick={onTitleTap}
            aria-label={`Open details for ${title}`}
          >
            {avatar}
            <div className="min-w-0 flex-1">
              <h2 className="text-white font-medium text-[15px] leading-none truncate group-hover:text-white transition-colors">
                {title}
              </h2>
              <div className="text-xs mt-0.5 truncate">{status}</div>
            </div>
          </button>
        )}
      </div>
      <div
        className="flex items-center gap-1 flex-shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
