"use client";

import { MessageCircle, Phone, CircleDashed, Users, Newspaper, Sparkles, Sun, Moon } from "lucide-react";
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
    { id: "chats", label: "Chats", icon: <MessageCircle className="w-6 h-6" /> },
    { id: "calls", label: "Calls", icon: <Phone className="w-6 h-6" /> },
    { id: "status", label: "Status", icon: <CircleDashed className="w-6 h-6" /> },
    { id: "communities", label: "Groups", icon: <Users className="w-6 h-6" /> },
    { id: "channels", label: "Channels", icon: <Newspaper className="w-6 h-6" /> },
    { id: "ai", label: "AI", icon: <Sparkles className="w-6 h-6" /> },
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
              <Sun className="w-6 h-6" />
            ) : (
              <Moon className="w-6 h-6" />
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
