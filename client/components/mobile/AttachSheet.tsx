"use client";

import { X } from "lucide-react";
import {
  type AttachmentKind,
  getAttachmentItems,
} from "@/components/attachments";

export interface AttachSheetProps {
  viewOnce: boolean;
  onPick: (kind: AttachmentKind) => void;
  onClose: () => void;
  /** Legacy props (mapped to onPick) */
  onDocument?: () => void;
  onLocation?: () => void;
  onContact?: () => void;
  onEmoji?: () => void;
  onStickers?: () => void;
  onSchedule?: () => void;
  onToggleViewOnce?: () => void;
  onVideoNote?: () => void;
}

/**
 * Phone-style attachment sheet: Photo · Video · File · Location · Contact ·
 * Poll · Payment · View-once · Schedule.
 */
export default function AttachSheet({
  viewOnce, onPick, onClose,
  onDocument, onLocation, onContact, onSchedule, onToggleViewOnce,
}: AttachSheetProps) {
  const pick = (kind: AttachmentKind) => {
    if (kind === "file" && onDocument) { onDocument(); return; }
    if (kind === "location" && onLocation) { onLocation(); return; }
    if (kind === "contact" && onContact) { onContact(); return; }
    if (kind === "schedule" && onSchedule) { onSchedule(); return; }
    if (kind === "viewonce" && onToggleViewOnce) { onToggleViewOnce(); return; }
    onPick(kind);
  };

  const items = getAttachmentItems(viewOnce);

  return (
    <div className="fixed inset-0 z-sheet flex items-end justify-center" onClick={onClose} role="dialog" aria-label="Attachments">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div
        className="relative w-full bg-surface-elevated border-t border-line-strong rounded-t-3xl p-4 pb-[max(2rem,env(safe-area-inset-bottom))] animate-sheet-up max-h-[70vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-12 h-1.5 bg-white/15 rounded-full mx-auto mb-4" />
        <div className="grid grid-cols-3 gap-3">
          {items.map(({ kind, label, Icon, tint, active }) => (
            <button
              key={kind}
              onClick={() => { pick(kind); }}
              className={`flex flex-col items-center gap-2 py-3 rounded-2xl border active:scale-95 transition-transform ${
                active ? "bg-emerald-500/10 border-emerald-500/30" : "bg-surface border-line-subtle"
              }`}
            >
              <span className={`w-11 h-11 rounded-full bg-gradient-to-br ${tint} flex items-center justify-center`}>
                <Icon className="w-5 h-5 text-white" />
              </span>
              <span className={`text-[10px] text-center leading-tight ${active ? "text-emerald-300 font-semibold" : "text-white/70"}`}>{label}</span>
            </button>
          ))}
        </div>
        <button
          onClick={onClose}
          aria-label="Close attachments"
          className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/[0.06] flex items-center justify-center text-white/60"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
