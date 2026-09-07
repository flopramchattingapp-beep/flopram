"use client";

import type { ReactNode } from "react";
import NavigationSidebar from "@/components/NavigationSidebar";
import type { NavTab } from "@/components/NavigationSidebar";

/**
 * macOS Tauri shell: same 3-pane as DesktopShell but with macOS
 * traffic-light safe area and vibrancy-friendly chrome. Separated
 * so macOS can diverge (e.g. native titlebar, blur) without touching
 * Windows/Linux/web.
 */
export default function MacShell({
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
    <div className="flex flex-1 min-h-0 bg-[#0a0a0f]">
      {/* macOS traffic-light inset */}
      <div className="pt-3 flex flex-1 min-h-0">
        <NavigationSidebar activeTab={activeTab} onTabChange={onTabChange} />
        <div className="flex flex-1 min-h-0 rounded-tl-2xl overflow-hidden border border-white/[0.06] ml-1">
          <div className="w-[320px] shrink-0 border-r border-white/[0.06] bg-[#0f0f14]/80 backdrop-blur flex flex-col min-h-0">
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
    </div>
  );
}
