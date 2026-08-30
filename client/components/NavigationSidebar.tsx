"use client";

import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "./ThemeContext";
import Logo from "./Logo";
import Tooltip from "./ui/Tooltip";

export type NavTab = "chats" | "calls" | "status" | "communities" | "channels" | "ai" | "settings";

interface NavigationSidebarProps {
  activeTab: NavTab;
  onTabChange: (navTab: NavTab) => void;
}

export default function NavigationSidebar({ activeTab, onTabChange }: NavigationSidebarProps) {
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();

  const tabs: { id: NavTab; label: string; icon: JSX.Element }[] = [
    {
      id: "chats",
      label: "Chats",
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
        </svg>
      ),
    },
    {
      id: "calls",
      label: "Calls",
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
        </svg>
      ),
    },
    {
      id: "status",
      label: "Status",
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="9" strokeWidth="1.5" strokeDasharray="4 2" />
          <circle cx="12" cy="12" r="3" strokeWidth="1.5" />
        </svg>
      ),
    },
    {
      id: "communities",
      label: "Groups",
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
          <circle cx="9" cy="7" r="4" strokeWidth="1.5" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M23 21v-2a4 4 0 00-3-3.87" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 3.13a4 4 0 010 7.75" />
        </svg>
      ),
    },
    {
      id: "channels",
      label: "Channels",
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" />
        </svg>
      ),
    },
    {
      id: "ai",
      label: "AI",
      icon: (
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.75 3.104v5.714a2.25 2.25 0 01-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 014.5 0m0 0v5.714a2.25 2.25 0 00.659 1.591L19 14.5m-4.25-11.396c.251.023.501.05.75.082M12 21a8.966 8.966 0 005.982-2.275M12 21a8.966 8.966 0 01-5.982-2.275M15.75 3.186a24.28 24.28 0 012.164.137m-15.56 0c.25-.032.5-.063.75-.095M12 3v2.25" />
        </svg>
      ),
    },
  ];

  return (
    <>
      {/* Desktop sidebar */}
      <div className="hidden md:flex w-[68px] h-full bg-gray-900 flex-col items-center border-r border-gray-800">
        <div className="pt-3 pb-2">
          <Logo variant="icon" size="sm" />
        </div>
        <div className="flex-1 flex flex-col items-center gap-1">
          {tabs.map((tab) => (
            <Tooltip key={tab.id} content={tab.label} side="right">
              <button
                onClick={() => onTabChange(tab.id)}
                aria-label={tab.label}
                className={`w-12 h-12 rounded-xl flex items-center justify-center transition-all hover:scale-[1.02] active:scale-[0.97] ${
                  activeTab === tab.id
                    ? "bg-green-600/20 text-green-500"
                    : "text-gray-400 hover:text-white hover:bg-gray-800"
                }`}
              >
                {tab.icon}
              </button>
            </Tooltip>
          ))}
        </div>

        <div className="flex flex-col items-center gap-2 pb-4">
          <Tooltip content={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} side="right">
            <button
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              aria-label="Toggle theme"
              className="w-12 h-12 rounded-xl flex items-center justify-center transition-all hover:scale-[1.02] active:scale-[0.97] text-gray-400 hover:text-white hover:bg-gray-800"
            >
            {theme === "dark" ? (
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
              </svg>
            ) : (
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
              </svg>
            )}
            </button>
            </Tooltip>
          <Tooltip content={user?.username || "Settings"} side="right">
            <button
              onClick={() => onTabChange("settings")}
              aria-label="Settings"
              className={`w-12 h-12 rounded-xl flex items-center justify-center transition-all overflow-hidden hover:scale-[1.02] active:scale-[0.97] ${
                activeTab === "settings"
                  ? "bg-green-600/20 ring-2 ring-green-500"
                  : "hover:bg-gray-800"
              }`}
            >
            <div className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-all ${
              activeTab === "settings"
                ? "border-green-500 bg-green-600 text-white"
                : "border-gray-600 bg-green-600 text-white hover:border-green-500"
            }`}>
              {user?.avatar ? (
                <img src={user.avatar} alt="" className="w-full h-full rounded-full object-cover" />
              ) : (
                user?.username?.charAt(0).toUpperCase()
              )}
            </div>
          </button>
            </Tooltip>
        </div>
      </div>

      {/* Mobile bottom bar */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-gray-900 border-t border-gray-800 safe-area-bottom">
        <div className="flex items-center justify-around px-1 py-1">
          {tabs.slice(0, 6).map((tab) => (
            <button
              key={tab.id}
              onClick={() => onTabChange(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-2 px-2 min-h-[52px] min-w-[48px] flex-1 rounded-lg transition-all min-w-0 ${
                activeTab === tab.id
                  ? "text-green-500"
                  : "text-gray-500"
              }`}
            >
              {tab.icon}
              <span className="text-[10px] leading-tight">{tab.label}</span>
            </button>
          ))}
          <button
            onClick={() => onTabChange("settings")}
            className={`flex flex-col items-center justify-center gap-0.5 py-2 px-2 min-h-[52px] min-w-[48px] flex-1 rounded-lg transition-all min-w-0 ${
              activeTab === "settings"
                ? "text-green-500"
                : "text-gray-500"
            }`}
          >
            <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold border transition-all ${
              activeTab === "settings"
                ? "border-green-500 bg-green-600 text-white"
                : "border-gray-600 bg-green-600 text-white"
            }`}>
              {user?.avatar ? (
                <img src={user.avatar} alt="" className="w-full h-full rounded-full object-cover" />
              ) : (
                user?.username?.charAt(0).toUpperCase()
              )}
            </div>
            <span className="text-[10px] leading-tight">You</span>
          </button>
        </div>
      </div>
    </>
  );
}
