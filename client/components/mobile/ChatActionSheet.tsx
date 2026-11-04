"use client";

import {
  Info, BellOff, Bell, Archive, ArchiveRestore, Eraser, Trash2, X,
} from "lucide-react";
import { resolveMediaUrl } from "@/lib/media";

export type ChatListAction = "info" | "mute" | "archive" | "clear" | "delete";

interface ChatActionSheetProps {
  chatName: string;
  avatarUrl?: string | null;
  muted: boolean;
  archived: boolean;
  onAction: (action: ChatListAction) => void;
  onClose: () => void;
}

/**
 * WhatsApp-style long-press sheet for a conversation: contact/group info,
 * mute, archive, clear history, delete. Phone only.
 */
export default function ChatActionSheet({
  chatName, avatarUrl, muted, archived, onAction, onClose,
}: ChatActionSheetProps) {
  const rows: {
    id: ChatListAction;
    label: string;
    Icon: typeof Info;
    danger?: boolean;
  }[] = [
    { id: "info", label: "Contact / group info", Icon: Info },
    { id: "mute", label: muted ? "Unmute notifications" : "Mute notifications", Icon: muted ? Bell : BellOff },
    { id: "archive", label: archived ? "Unarchive chat" : "Archive chat", Icon: archived ? ArchiveRestore : Archive },
    { id: "clear", label: "Clear chat history", Icon: Eraser },
    { id: "delete", label: "Delete chat", Icon: Trash2, danger: true },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" onClick={onClose} role="dialog" aria-label={`Actions for ${chatName}`}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div
        className="relative w-full bg-surface-elevated border-t border-line-strong rounded-t-3xl p-3 pb-[max(2rem,env(safe-area-inset-bottom))] animate-slideIn max-h-[70vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-12 h-1.5 bg-white/15 rounded-full mx-auto mb-2" />
        <div className="flex items-center gap-3 px-3 py-2.5">
          <span className="w-11 h-11 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-sm font-bold text-ink-primary overflow-hidden flex-shrink-0">
            {avatarUrl ? (
              <img src={resolveMediaUrl(avatarUrl)} alt="" className="w-full h-full object-cover" />
            ) : (
              chatName.charAt(0).toUpperCase()
            )}
          </span>
          <span className="text-ink-primary text-[15px] font-semibold truncate">{chatName}</span>
        </div>
        <div className="h-px bg-white/[0.06] my-1" />
        {rows.map(({ id, label, Icon, danger }) => (
          <button
            key={id}
            onClick={() => onAction(id)}
            className={`w-full px-4 py-3 text-left text-[15px] rounded-xl active:bg-white/10 flex items-center gap-3 ${danger ? "text-red-400" : "text-ink-primary"}`}
          >
            <span className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center flex-shrink-0">
              <Icon className="w-4 h-4" />
            </span>
            {label}
          </button>
        ))}
        <button
          onClick={onClose}
          aria-label="Close"
          className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/[0.06] flex items-center justify-center text-white/60"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
