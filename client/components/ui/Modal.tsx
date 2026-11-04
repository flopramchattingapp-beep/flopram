"use client";

import { ReactNode, useEffect } from "react";
import { X } from "lucide-react";

interface ModalProps {
  title?: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  size?: "sm" | "md" | "lg";
  dismissible?: boolean;
}

const SIZES = {
  sm: "max-w-sm",
  md: "max-w-md",
  lg: "max-w-lg",
};

/**
 * Generic accessible modal: overlay click + ESC to dismiss,
 * glass surface with soft blue glow, consistent across the app.
 */
export default function Modal({
  title,
  subtitle,
  onClose,
  children,
  size = "md",
  dismissible = true,
}: ModalProps) {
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
      className="fixed inset-0 z-modal flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onClick={() => dismissible && onClose()}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title || "Dialog"}
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${SIZES[size]} max-h-[90vh] overflow-y-auto rounded-2xl bg-surface-elevated border border-line-strong shadow-glow-soft ${"shadow-glass"}`}
      >
        {(title || dismissible) && (
          <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-1">
            <div className="min-w-0">
              {title && <h2 className="text-ink-primary font-semibold text-base">{title}</h2>}
              {subtitle && <p className="text-white/40 text-xs mt-0.5">{subtitle}</p>}
            </div>
            {dismissible && (
              <button
                onClick={onClose}
                aria-label="Close dialog"
                className="p-1.5 rounded-full bg-white/[0.06] text-white/60 hover:text-ink-primary hover:bg-white/10 transition-colors flex-shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
        <div className="px-5 py-4">{children}</div>
      </div>
    </div>
  );
}
