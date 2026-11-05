"use client";

import {
  House,
  MessageCircle,
  UsersRound,
  Sun,
  Moon,
  PanelsTopLeft,
  CircleDot,
  Sparkles,
  Phone,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "./ThemeContext";
import Logo from "./Logo";
import Tooltip from "./ui/Tooltip";
import { DESTINATIONS, type Destination } from "./nav";

export type NavTab = Destination;

const ICONS: Record<"home" | "chats" | "spaces" | "channels" | "updates" | "calls" | "assistant", JSX.Element> = {
  home: <House className="w-6 h-6" />,
  chats: <MessageCircle className="w-6 h-6" />,
  spaces: <UsersRound className="w-6 h-6" />,
  channels: <PanelsTopLeft className="w-6 h-6" />,
  updates: <CircleDot className="w-6 h-6" />,
  calls: <Phone className="w-6 h-6" />,
  assistant: <Sparkles className="w-6 h-6" />,
};

interface NavigationSidebarProps {
  activeTab: Destination;
  onTabChange: (navTab: Destination) => void;
  onOpenCalls: () => void;
  onOpenAssistant: () => void;
  activeContext: "calls" | "assistant" | null;
}

/**
 * Desktop rail. Renders the same destinations as the mobile dock;
 * AI remains a contextual view but is also directly accessible here.
 */
export default function NavigationSidebar({
  activeTab,
  onTabChange,
  onOpenCalls,
  onOpenAssistant,
  activeContext,
}: NavigationSidebarProps) {
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();
  const railItems = DESTINATIONS.filter(
    (d): d is { id: Exclude<Destination, "you" | "spaces">; label: string } => d.id !== "you" && d.id !== "spaces"
  );

  return (
    <div className="flex w-[56px] md:w-[68px] h-full flex-shrink-0 bg-background-secondary flex-col items-center border-r border-line-subtle">
      <div className="pt-3 pb-2">
        <Logo variant="icon" size="sm" />
      </div>
      <div className="flex-1 flex flex-col items-center gap-1">
        {railItems.map((tab) => (
          <Tooltip key={tab.id} content={tab.label} side="right">
            <button
              onClick={() => onTabChange(tab.id)}
              aria-label={tab.label}
              className={`w-12 h-12 rounded-xl flex items-center justify-center transition-all hover:scale-[1.02] active:scale-[0.97] ${
                activeTab === tab.id && !activeContext
                  ? "bg-green-600/20 text-green-500"
                  : "text-ink-tertiary hover:text-ink-primary hover:bg-surface"
              }`}
            >
              {ICONS[tab.id]}
            </button>
          </Tooltip>
        ))}
        {([
          { id: "calls", label: "Calls", onClick: onOpenCalls },
          { id: "spaces", label: "Communities", onClick: () => onTabChange("spaces") },
          { id: "assistant", label: "AI", onClick: onOpenAssistant },
        ] as const).map(({ id, label, onClick }) => (
          <Tooltip key={id} content={label} side="right">
            <button
              onClick={onClick}
              aria-label={label}
              className={`w-12 h-12 rounded-xl flex items-center justify-center transition-all hover:scale-[1.02] active:scale-[0.97] ${
                (id === "spaces" ? activeTab === "spaces" && !activeContext : activeContext === id)
                  ? "bg-green-600/20 text-green-500"
                  : "text-ink-tertiary hover:text-ink-primary hover:bg-surface"
              }`}
            >
              {ICONS[id]}
            </button>
          </Tooltip>
        ))}
      </div>

      <div className="flex flex-col items-center gap-2 pb-4">
        <Tooltip content={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} side="right">
          <button
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            aria-label="Toggle theme"
            className="w-12 h-12 rounded-xl flex items-center justify-center transition-all hover:scale-[1.02] active:scale-[0.97] text-ink-tertiary hover:text-ink-primary hover:bg-surface"
          >
          {theme === "dark" ? (
            <Sun className="w-6 h-6" />
          ) : (
            <Moon className="w-6 h-6" />
          )}
          </button>
          </Tooltip>
        <Tooltip content={user?.username || "You"} side="right">
          <button
            onClick={() => onTabChange("you")}
            aria-label="You"
            className={`w-12 h-12 rounded-xl flex items-center justify-center transition-all overflow-hidden hover:scale-[1.02] active:scale-[0.97] ${
              activeTab === "you"
                ? "bg-green-600/20 ring-2 ring-green-500"
                : "hover:bg-surface"
            }`}
          >
          <div className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-all ${
            activeTab === "you"
              ? "border-green-500 bg-green-600 text-white"
              : "border-line-strong bg-green-600 text-white hover:border-green-500"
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
  );
}
