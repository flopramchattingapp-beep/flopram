"use client";

import {
  Image as ImageIcon, Video, FileText, MapPin, Contact, BarChart3, CircleDollarSign, Eye, CalendarClock, X,
} from "lucide-react";
import type { AttachmentKind } from "@/components/AttachmentMenu";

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

  const items: {
    id: AttachmentKind;
    label: string;
    Icon: typeof FileText;
    tint: string;
    active?: boolean;
  }[] = [
    { id: "photo", label: "Photo", Icon: ImageIcon, tint: "from-emerald-500 to-teal-600" },
    { id: "video", label: "Video", Icon: Video, tint: "from-violet-500 to-indigo-600" },
    { id: "file", label: "File", Icon: FileText, tint: "from-[#2f7bff] to-[#1a4fb4]" },
    { id: "location", label: "Location", Icon: MapPin, tint: "from-sky-500 to-blue-600" },
    { id: "contact", label: "Contact", Icon: Contact, tint: "from-rose-500 to-pink-600" },
    { id: "poll", label: "Poll", Icon: BarChart3, tint: "from-amber-500 to-orange-600" },
    { id: "payment", label: "Payment", Icon: CircleDollarSign, tint: "from-yellow-500 to-amber-600" },
    { id: "viewonce", label: viewOnce ? "View-once on" : "View-once", Icon: Eye, tint: "from-teal-500 to-emerald-600", active: viewOnce },
    { id: "schedule", label: "Schedule", Icon: CalendarClock, tint: "from-slate-500 to-slate-700" },
  ];

  return (
    <div className="fixed inset-0 z-sheet flex items-end justify-center" onClick={onClose} role="dialog" aria-label="Attachments">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div
        className="relative w-full bg-[#0b1120] border-t border-white/10 rounded-t-3xl p-4 pb-8 animate-sheet-up max-h-[70vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-12 h-1.5 bg-white/15 rounded-full mx-auto mb-4" />
        <div className="grid grid-cols-3 gap-3">
          {items.map(({ id, label, Icon, tint, active }) => (
            <button
              key={id}
              onClick={() => { pick(id); }}
              className={`flex flex-col items-center gap-2 py-3 rounded-2xl border active:scale-95 transition-transform ${
                active ? "bg-emerald-500/10 border-emerald-500/30" : "bg-white/[0.04] border-white/[0.06]"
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
