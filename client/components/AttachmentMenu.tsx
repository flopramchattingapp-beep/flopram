"use client";

import { forwardRef } from "react";
import { Camera, Image as ImageIcon, FileText, Puzzle, Sparkles } from "lucide-react";
import {
  type AttachmentKind,
  getAttachmentItems,
} from "./attachments";

export type { AttachmentKind } from "./attachments";

interface AttachmentMenuProps {
  viewOnceActive?: boolean;
  onSelect: (kind: AttachmentKind) => void;
  /** Legacy props kept for compatibility (mapped to onSelect). */
  onDocument?: () => void;
  onLocation?: () => void;
  onContact?: () => void;
  onCamera?: () => void;
  onPlugins?: () => void;
  onThinkHarder?: () => void;
}

/**
 * Flopram attachment menu: Photo · Video · File · Location · Contact ·
 * Poll · Payment · View-once · Schedule.
 * Floating glass card that sits above the composer capsule.
 */
const AttachmentMenu = forwardRef<HTMLDivElement, AttachmentMenuProps>(function AttachmentMenu(
  { viewOnceActive, onSelect, onDocument, onLocation, onContact, onCamera, onPlugins, onThinkHarder },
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

  const items = getAttachmentItems(!!viewOnceActive);

  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Attachments"
      className="absolute bottom-full left-0 right-0 sm:right-auto mb-2 sm:w-[320px] rounded-3xl border border-white/10 bg-[#0b1120]/90 backdrop-blur-2xl shadow-[0_24px_60px_-16px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.07)] p-3 z-50 animate-pop-in"
    >
      <div className="space-y-1">
        {[
          { label: "Camera", Icon: Camera, action: onCamera },
          { label: "Photos", Icon: ImageIcon, action: () => pick("photo") },
          { label: "Files", Icon: FileText, action: onDocument || (() => pick("file")) },
          { label: "Plugins", Icon: Puzzle, action: onPlugins },
          { label: "Think harder", Icon: Sparkles, action: onThinkHarder },
        ].map(({ label, Icon, action }) => (
          <button key={label} role="menuitem" onClick={action} className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-white/90 hover:bg-white/[0.08] active:bg-white/[0.12] transition-colors">
            <span className="w-10 h-10 rounded-full bg-[#34363a] flex items-center justify-center text-white"><Icon className="w-5 h-5" /></span>
            <span>{label}</span>
          </button>
        ))}
      </div>
      <div className="mt-2 border-t border-white/10 pt-2">
        <p className="px-3 pb-1 text-[10px] uppercase tracking-wider text-white/40">More Flopram actions</p>
        <div className="grid grid-cols-3 gap-2">
          {items.filter(({kind}) => kind !== "photo" && kind !== "file").map(({ kind, label, Icon, tint, active }) => (
            <button key={kind} role="menuitem" onClick={() => pick(kind)} className={`flex flex-col items-center gap-1.5 py-2 px-1 rounded-xl border transition-all active:scale-95 hover:bg-white/[0.06] ${active ? "bg-emerald-500/10 border-emerald-500/30" : "bg-white/[0.03] border-white/[0.06]"}`}>
              <span className={`w-9 h-9 rounded-full bg-gradient-to-br ${tint} flex items-center justify-center`}><Icon className="w-4 h-4 text-white" /></span>
              <span className="text-[10px] text-white/70">{label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
});

export default AttachmentMenu;
