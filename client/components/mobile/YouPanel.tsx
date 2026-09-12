"use client";

import { Bookmark, Folder, Ghost, Settings, ChevronRight } from "lucide-react";
import type { User } from "@/lib/types";
import FlopramAvatar from "@/components/ui/FlopramAvatar";
import Divider from "@/components/ui/Divider";

interface YouPanelProps {
  user: User | null;
  onOpenSaved: () => void;
  onOpenFolders: () => void;
  onOpenGhost: () => void;
  onOpenSettings: () => void;
}

/**
 * The "You" primary destination: identity header plus shortcuts to the
 * personal corners of the app. Rows deep-link into existing flows —
 * no new screens.
 */
export default function YouPanel({ user, onOpenSaved, onOpenFolders, onOpenGhost, onOpenSettings }: YouPanelProps) {
  const rows = [
    { id: "saved", label: "Saved messages", sub: "Your private notes", Icon: Bookmark, tint: "from-amber-500 to-orange-600", onTap: onOpenSaved },
    { id: "folders", label: "Chat folders", sub: "Organize conversations", Icon: Folder, tint: "from-brand-500 to-indigo-600", onTap: onOpenFolders },
    { id: "ghost", label: "Ghost mode", sub: "Vanishing conversations", Icon: Ghost, tint: "from-zinc-500 to-zinc-700", onTap: onOpenGhost },
    { id: "settings", label: "Settings", sub: "Privacy, devices, appearance", Icon: Settings, tint: "from-white/20 to-white/5", onTap: onOpenSettings },
  ] as const;

  return (
    <div className="h-full min-h-0 overflow-y-auto overscroll-contain px-5 py-6">
      <div className="flex flex-col items-center text-center">
        <FlopramAvatar username={user?.username} src={user?.avatar} online={null} size="xl" showStatus={false} />
        <h2 className="text-h2 text-white mt-3">{user?.username || "You"}</h2>
        <p className="text-body-sm text-white/40 mt-0.5">This is how the network sees you</p>
      </div>

      <div className="mt-6">
        <Divider label="Personal" className="mb-3" />
        <div className="space-y-1">
          {rows.map(({ id, label, sub, Icon, tint, onTap }) => (
            <button
              key={id}
              onClick={onTap}
              className="w-full flex items-center gap-3.5 p-3 rounded-2xl hover:bg-white/[0.04] border border-transparent hover:border-white/[0.06] active:scale-[0.99] transition-all text-left min-h-[64px]"
            >
              <span className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${tint} flex items-center justify-center flex-shrink-0 shadow-card`}>
                <Icon className="w-5 h-5 text-white" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-[15px] font-medium text-white">{label}</span>
                <span className="block text-xs text-white/40 truncate">{sub}</span>
              </span>
              <ChevronRight className="w-4 h-4 text-white/25 flex-shrink-0" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
