"use client";

import { ReactNode, useEffect } from "react";
import { X } from "lucide-react";

interface BottomSheetProps {
  title?: string;
  onClose: () => void;
  children: ReactNode;
  dismissible?: boolean;
}

/**
 * The one bottom sheet: dimmed backdrop, grab handle, rounded panel,
 * slide-up entry, ESC/backdrop dismiss. Replaces the hand-rolled sheets
 * scattered across chat, menus and pickers.
 */
export default function BottomSheet({ title, onClose, children, dismissible = true }: BottomSheetProps) {
  useEffect(() => {
    if (!dismissible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [dismissible, onClose]);

  return (
    <div
      className="fixed inset-0 z-sheet flex items-end justify-center"
      onClick={() => dismissible && onClose()}
      role="presentation"
    >
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm animate-fade-in" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title || "Options"}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full bg-surface-elevated border-t border-line-strong rounded-t-3xl shadow-pop animate-sheet-up max-h-[75vh] flex flex-col overflow-hidden"
      >
        <div className="w-12 h-1.5 bg-white/15 rounded-full mx-auto mt-3 mb-1 flex-shrink-0" />
        {(title || dismissible) && (
          <div className="flex items-center justify-between gap-3 px-4 py-2 flex-shrink-0">
            <h2 className="text-ink-primary font-semibold text-[15px] truncate">{title}</h2>
            {dismissible && (
              <button
                onClick={onClose}
                aria-label="Close"
                className="w-8 h-8 rounded-full bg-white/[0.06] flex items-center justify-center text-white/60 hover:text-ink-primary active:scale-95 transition-all flex-shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
        <div
          className="overflow-y-auto overscroll-contain px-3 pt-1 pb-[max(2rem,env(safe-area-inset-bottom))]"
        >
          {children}
        </div>
      </div>
    </div>
  );
}
