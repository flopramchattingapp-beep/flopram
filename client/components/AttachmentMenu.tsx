"use client";

import { forwardRef } from "react";
import {
  Image as ImageIcon,
  Video,
  FileText,
  MapPin,
  Contact,
  BarChart3,
  CircleDollarSign,
  Eye,
  CalendarClock,
} from "lucide-react";

export type AttachmentKind =
  | "photo"
  | "video"
  | "file"
  | "location"
  | "contact"
  | "poll"
  | "payment"
  | "viewonce"
  | "schedule";

interface AttachmentMenuProps {
  viewOnceActive?: boolean;
  onSelect: (kind: AttachmentKind) => void;
  /** Legacy props kept for compatibility (mapped to onSelect). */
  onDocument?: () => void;
  onLocation?: () => void;
  onContact?: () => void;
}

/**
 * Flopram attachment menu: Photo · Video · File · Location · Contact ·
 * Poll · Payment · View-once · Schedule.
 * Floating glass card that sits above the composer capsule.
 */
const AttachmentMenu = forwardRef<HTMLDivElement, AttachmentMenuProps>(function AttachmentMenu(
  { viewOnceActive, onSelect, onDocument, onLocation, onContact },
  ref
) {
  const pick = (kind: AttachmentKind) => {
    if (kind === "file" && onDocument) {
      onDocument();
      return;
    }
    if (kind === "location" && onLocation) {
      onLocation();
      return;
    }
    if (kind === "contact" && onContact) {
      onContact();
      return;
    }
    onSelect(kind);
  };

  const items: { kind: AttachmentKind; label: string; hint: string; Icon: typeof FileText; tint: string; active?: boolean }[] = [
    { kind: "photo", label: "Photo", hint: "Gallery", Icon: ImageIcon, tint: "from-emerald-500 to-teal-600" },
    { kind: "video", label: "Video", hint: "Clips", Icon: Video, tint: "from-violet-500 to-indigo-600" },
    { kind: "file", label: "File", hint: "Docs", Icon: FileText, tint: "from-[#2f7bff] to-[#1a4fb4]" },
    { kind: "location", label: "Location", hint: "Share", Icon: MapPin, tint: "from-sky-500 to-blue-600" },
    { kind: "contact", label: "Contact", hint: "Share", Icon: Contact, tint: "from-rose-500 to-pink-600" },
    { kind: "poll", label: "Poll", hint: "Vote", Icon: BarChart3, tint: "from-amber-500 to-orange-600" },
    { kind: "payment", label: "Payment", hint: "Send", Icon: CircleDollarSign, tint: "from-yellow-500 to-amber-600" },
    { kind: "viewonce", label: viewOnceActive ? "View-once on" : "View-once", hint: "Once", Icon: Eye, tint: "from-teal-500 to-emerald-600", active: viewOnceActive },
    { kind: "schedule", label: "Schedule", hint: "Later", Icon: CalendarClock, tint: "from-slate-500 to-slate-700" },
  ];

  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Attachments"
      className="absolute bottom-full left-0 right-0 sm:right-auto mb-2 sm:w-[320px] rounded-3xl border border-white/10 bg-[#0b1120]/90 backdrop-blur-2xl shadow-[0_24px_60px_-16px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.07)] p-3 z-50 animate-pop-in"
    >
      <div className="grid grid-cols-3 gap-2">
        {items.map(({ kind, label, Icon, tint, active }) => (
          <button
            key={kind}
            role="menuitem"
            onClick={() => pick(kind)}
            className={`flex flex-col items-center gap-1.5 py-3 px-1 rounded-2xl border transition-all active:scale-95 hover:bg-white/[0.06] ${
              active ? "bg-emerald-500/10 border-emerald-500/30" : "bg-white/[0.03] border-white/[0.06]"
            }`}
          >
            <span className={`w-11 h-11 rounded-full bg-gradient-to-br ${tint} flex items-center justify-center shadow-md flex-shrink-0`}>
              <Icon className="w-5 h-5 text-white" />
            </span>
            <span className={`text-[11px] leading-none text-center ${active ? "text-emerald-300 font-semibold" : "text-white/75 font-medium"}`}>
              {label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
});

export default AttachmentMenu;
