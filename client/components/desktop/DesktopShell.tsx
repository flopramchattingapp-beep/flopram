"use client";

import type { ReactNode } from "react";
import NavigationSidebar from "@/components/NavigationSidebar";
import type { NavTab } from "@/components/NavigationSidebar";

/**
 * Desktop / web shell: sidebar + centre list + conversation.
 * Distinct from MobileShell: 3-pane layout, large type, hover states,
 * keyboard-first. Rendered when !isMobile && !isTauri-or-capacitor-mac-window.
 * Kept intentionally separate so web/desktop can evolve independently of phone.
 */
export default function DesktopShell({
  activeTab,
  onTabChange,
  list,
  conversation,
  details,
  emptyHint,
}: {
  activeTab: NavTab;
  onTabChange: (t: NavTab) => void;
  list: ReactNode;
  conversation: ReactNode | null;
  details: ReactNode | null;
  emptyHint: ReactNode;
}) {
  return (
    <div className="flex flex-1 min-h-0">
      <NavigationSidebar activeTab={activeTab} onTabChange={onTabChange} />
      <div className="flex flex-1 min-h-0">
        <div className="w-[320px] shrink-0 border-r border-white/[0.06] bg-[#0a0a0f] flex flex-col min-h-0">
          {list}
        </div>
        <div className="flex-1 min-h-0 flex flex-col bg-[#0b0b12] min-w-0">
          {conversation ?? emptyHint}
        </div>
        {details ? (
          <div className="w-[360px] shrink-0 border-l border-white/[0.06] bg-[#0f0f14] flex flex-col min-h-0 overflow-y-auto">
            {details}
          </div>
        ) : null}
      </div>
    </div>
  );
}
