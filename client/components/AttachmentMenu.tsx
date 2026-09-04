"use client";

import { forwardRef } from "react";
import { FileText, MapPin, Contact } from "lucide-react";

interface AttachmentMenuProps {
  onDocument: () => void;
  onLocation?: () => void;
  onContact?: () => void;
}

/**
 * Reusable attachment picker menu for the message composer:
 * document, live location and contact sharing.
 */
const AttachmentMenu = forwardRef<HTMLDivElement, AttachmentMenuProps>(function AttachmentMenu(
  { onDocument, onLocation, onContact },
  ref
) {
  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Attachments"
      className="absolute bottom-20 left-14 bg-[#121217]/95 border border-white/10 rounded-2xl p-2 shadow-2xl backdrop-blur-xl z-50 space-y-1"
    >
      <button
        role="menuitem"
        onClick={onDocument}
        className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-white/80 hover:bg-white/[0.06] rounded-xl transition-colors"
      >
        <FileText className="w-4 h-4 text-blue-400" /> Document
      </button>
      {onLocation && (
        <button
          role="menuitem"
          onClick={onLocation}
          className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-white/80 hover:bg-white/[0.06] rounded-xl transition-colors"
        >
          <MapPin className="w-4 h-4 text-green-400" /> Location
        </button>
      )}
      {onContact && (
        <button
          role="menuitem"
          onClick={onContact}
          className="flex items-center gap-2.5 w-full px-3 py-2 text-sm text-white/80 hover:bg-white/[0.06] rounded-xl transition-colors"
        >
          <Contact className="w-4 h-4 text-purple-400" /> Contact
        </button>
      )}
    </div>
  );
});

export default AttachmentMenu;
