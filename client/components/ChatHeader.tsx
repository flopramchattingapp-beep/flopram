"use client";

import { ReactNode } from "react";
import { ArrowLeft, Lock } from "lucide-react";
import { resolveMediaUrl } from "@/lib/media";
import SafeImage from "@/components/ui/SafeImage";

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
  onAvatarImageTap?: (url: string) => void;
  avatarRing?: boolean;
  /** Action buttons / menus rendered on the right (calls, search, overflow…). */
  children?: ReactNode;
}

/**
 * Flopram conversation header: back · avatar · name · presence ·
 * subtle security state · voice / video / more.
 * The "End-to-end encrypted" hint stays a quiet pill, never a banner.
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
  onAvatarImageTap,
  avatarRing = false,
  children,
}: ChatHeaderProps) {
  const avatar = (
    <div className="relative flex-shrink-0">
      <div
        className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold text-white overflow-hidden border border-white/15 ${avatarGradient} ${avatarRing ? "ring-2 ring-emerald-400/80 ring-offset-2 ring-offset-[#05070d]" : ""}`}
      >
        {avatarUrl ? (
          <SafeImage
            src={resolveMediaUrl(avatarUrl)}
            alt=""
            className="w-full h-full"
            imgClassName="w-full h-full object-cover"
            fallback={<span className="text-sm font-bold text-white">{avatarFallback}</span>}
          />
        ) : (
          avatarFallback
        )}
      </div>
      {online !== null && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#05070d] pointer-events-none ${online ? "bg-emerald-400" : "bg-white/25"}`}
          aria-hidden
        />
      )}
    </div>
  );
  return (
    <div
      className={`relative z-30 px-3 sm:px-4 pt-3 pb-2 border-b border-white/[0.06] ${
        isApple ? "bg-[#05070d]/70 backdrop-blur-2xl" : "bg-[#070b16]/80 backdrop-blur-xl"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {showBack && onBack && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onBack();
              }}
              aria-label="Back to chats"
              className="w-9 h-9 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 active:scale-95 transition-all flex-shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          {onAvatarTap ? (
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <span className="relative flex-shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (avatarUrl && onAvatarImageTap) onAvatarImageTap(resolveMediaUrl(avatarUrl));
                    else onAvatarTap();
                  }}
                  aria-label={avatarUrl && onAvatarImageTap ? "View profile picture" : avatarRing ? "View status updates" : "View profile"}
                  className="cursor-pointer bg-transparent border-none p-0 outline-none flex-shrink-0 rounded-full"
                >
                  {avatar}
                </button>
                {avatarRing && onAvatarImageTap && (
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onAvatarTap();
                    }}
                    aria-label="View status updates"
                    className="absolute -bottom-1 -right-1 z-10 h-5 w-5 rounded-full border-2 border-[#05070d] bg-emerald-400"
                  />
                )}
              </span>
              <button
                type="button"
                className="min-w-0 flex-1 cursor-pointer group text-left bg-transparent border-none p-0 outline-none"
                onClick={onTitleTap}
                aria-label="Conversation details"
              >
                <h2 className="text-white font-semibold text-[15px] leading-tight whitespace-normal break-words transition-colors">
                  {title}
                </h2>
                <div className="hidden md:flex text-xs mt-0.5 truncate items-center gap-1.5 min-w-0">
                  <span className="text-white/55 truncate">{status}</span>
                  <span className="inline-flex items-center gap-1 text-[10px] text-white/35 bg-white/[0.04] border border-white/[0.07] rounded-full px-2 py-px flex-shrink-0">
                    <Lock className="w-2.5 h-2.5 text-emerald-400/70" aria-hidden />
                    End-to-end encrypted
                  </span>
                </div>
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer group text-left bg-transparent border-none p-0 outline-none"
              onClick={onTitleTap}
              aria-label="Conversation details"
            >
              {avatar}
              <div className="min-w-0 flex-1">
                <h2 className="text-white font-semibold text-[15px] leading-tight whitespace-normal break-words transition-colors">
                  {title}
                </h2>
                <div className="hidden md:flex text-xs mt-0.5 truncate items-center gap-1.5 min-w-0">
                  <span className="text-white/55 truncate">{status}</span>
                  <span className="inline-flex items-center gap-1 text-[10px] text-white/35 bg-white/[0.04] border border-white/[0.07] rounded-full px-2 py-px flex-shrink-0">
                    <Lock className="w-2.5 h-2.5 text-emerald-400/70" aria-hidden />
                    End-to-end encrypted
                  </span>
                </div>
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
    </div>
  );
}
