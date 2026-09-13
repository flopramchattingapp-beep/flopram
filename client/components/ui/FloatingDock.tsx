"use client";

import type { ComponentType } from "react";

export interface DockItem {
  id: string;
  label: string;
  Icon: ComponentType<{ className?: string; strokeWidth?: number | string }>;
  badge?: string | null;
  dot?: boolean;
}

interface FloatingDockProps {
  items: DockItem[];
  activeId: string;
  onSelect: (id: string) => void;
  /** Active glow language. Blue is the Flopram shell default. */
  tone?: "blue" | "emerald";
}

/**
 * Floating glass navigation dock for phone shells: centered pill with
 * icon + micro-label tabs, subtle active glow, unread badges, safe-area
 * aware. One dock for the whole app. Floats above the background —
 * never a flat full-width bar.
 */
const TONES = {
  blue: {
    text: "text-sky-300",
    pill: "bg-sky-500/10 border-sky-400/25 shadow-glow-soft",
  },
  emerald: {
    text: "text-emerald-400",
    pill: "bg-emerald-500/10 border-emerald-500/20",
  },
} as const;

export default function FloatingDock({ items, activeId, onSelect, tone = "blue" }: FloatingDockProps) {
  const t = TONES[tone];
  return (
    <nav
      aria-label="Primary"
      className="pointer-events-auto mx-auto mb-4 safe-area-bottom w-fit max-w-[calc(100vw-2rem)] rounded-full bg-ink-900/90 backdrop-blur-xl border border-white/[0.08] shadow-dock px-2 py-1.5"
    >
      <div className="flex items-center gap-0.5">
        {items.map(({ id, label, Icon, badge, dot }) => {
          const active = id === activeId;
          return (
            <button
              key={id}
              onClick={() => onSelect(id)}
              aria-label={label}
              aria-current={active ? "page" : undefined}
              className={`relative flex flex-col items-center gap-0.5 px-3.5 py-1.5 rounded-full min-w-[56px] min-h-[52px] active:scale-95 transition-all flopram-focus ${
                active ? t.text : "text-white/40 hover:text-white/70"
              }`}
            >
              {active && (
                <span className={`absolute inset-0 rounded-full border ${t.pill}`} aria-hidden />
              )}
              <span className="relative">
                <Icon className="w-6 h-6" strokeWidth={active ? 2.4 : 1.8} />
                {badge && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-gradient-to-br from-sky-400 to-brand-500 text-[#020409] text-[10px] font-bold flex items-center justify-center">
                    {badge}
                  </span>
                )}
                {dot && !badge && (
                  <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-ink-900" />
                )}
              </span>
              <span className={`relative text-[10px] leading-none ${active ? "font-semibold" : "font-medium"}`}>
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
