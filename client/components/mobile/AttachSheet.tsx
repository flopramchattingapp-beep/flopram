"use client";

import {
  FileText, MapPin, User, Smile, Sticker, CalendarClock, Eye, Video, X,
} from "lucide-react";

export interface AttachSheetProps {
  onDocument: () => void;
  onLocation?: () => void;
  onContact?: () => void;
  onEmoji: () => void;
  onStickers: () => void;
  onSchedule?: () => void;
  viewOnce: boolean;
  onToggleViewOnce: () => void;
  onVideoNote: () => void;
  onClose: () => void;
}

/**
 * Phone-style (+) bottom sheet: every composer extra lives behind one tap
 * so the input row stays roomy: [+] [message…] [mic/send].
 * Rendered on mobile only; desktop keeps its inline button row.
 */
export default function AttachSheet({
  onDocument, onLocation, onContact, onEmoji, onStickers,
  onSchedule, viewOnce, onToggleViewOnce, onVideoNote, onClose,
}: AttachSheetProps) {
  const items: {
    id: string;
    label: string;
    Icon: typeof FileText;
    tint: string;
    onTap?: () => void;
    active?: boolean;
  }[] = [
    { id: "doc", label: "Document", Icon: FileText, tint: "from-violet-500 to-indigo-600", onTap: onDocument },
    ...(onLocation ? [{ id: "loc", label: "Location", Icon: MapPin, tint: "from-emerald-500 to-teal-600", onTap: onLocation } as const] : []),
    ...(onContact ? [{ id: "contact", label: "Contact", Icon: User, tint: "from-blue-500 to-cyan-600", onTap: onContact } as const] : []),
    { id: "emoji", label: "Emoji", Icon: Smile, tint: "from-amber-500 to-orange-600", onTap: onEmoji },
    { id: "stickers", label: "Stickers", Icon: Sticker, tint: "from-pink-500 to-rose-600", onTap: onStickers },
    ...(onSchedule ? [{ id: "schedule", label: "Schedule", Icon: CalendarClock, tint: "from-sky-500 to-blue-600", onTap: onSchedule } as const] : []),
    { id: "viewonce", label: viewOnce ? "View once: on" : "View once", Icon: Eye, tint: "from-teal-500 to-emerald-600", onTap: onToggleViewOnce, active: viewOnce },
    { id: "video", label: "Video note", Icon: Video, tint: "from-red-500 to-orange-600", onTap: onVideoNote },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" onClick={onClose} role="dialog" aria-label="Attachments">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div
        className="relative w-full bg-gray-900 border-t border-gray-800 rounded-t-3xl p-4 pb-8 animate-slideIn max-h-[70vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-12 h-1.5 bg-gray-700 rounded-full mx-auto mb-4" />
        <div className="grid grid-cols-4 gap-3">
          {items.map(({ id, label, Icon, tint, onTap, active }) => (
            <button
              key={id}
              onClick={() => { onTap?.(); }}
              className={`flex flex-col items-center gap-2 py-3 rounded-2xl border active:scale-95 transition-transform ${
                active ? "bg-emerald-500/15 border-emerald-500/40" : "bg-white/[0.04] border-white/[0.06]"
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
