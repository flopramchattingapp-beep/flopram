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
 * icon + micro-label tabs, unread badges, safe-area aware. Floats above
 * the background — never a flat full-width bar.
 *
 * Active language (no filled pills): the icon lifts slightly under a soft
 * blue/cyan glow with a short indicator bar; inactive items stay muted.
 */
const TONES = {
  blue: {
    text: "text-sky-200",
    glow: "drop-shadow-[0_0_10px_rgba(56,189,248,0.55)]",
    bar: "bg-gradient-to-r from-brand-400 to-cyan-300 shadow-[0_0_8px_rgba(56,189,248,0.8)]",
  },
  emerald: {
    text: "text-emerald-300",
    glow: "drop-shadow-[0_0_10px_rgba(52,211,153,0.55)]",
    bar: "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]",
  },
} as const;

export default function FloatingDock({ items, activeId, onSelect, tone = "blue" }: FloatingDockProps) {
  const t = TONES[tone];
  return (
    <nav
      aria-label="Primary"
      className="pointer-events-auto mx-auto mb-4 safe-area-bottom w-[calc(100vw-1rem)] max-w-[calc(100vw-1rem)] sm:w-fit rounded-[24px] bg-[#04070f]/85 backdrop-blur-2xl border border-white/[0.09] shadow-[0_18px_44px_-12px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.06)] px-2 py-2"
    >
      <div className="flex items-center gap-0.5 overflow-x-auto [&::-webkit-scrollbar]:hidden" style={{ scrollbarWidth: "none" }}>
        {items.map(({ id, label, Icon, badge, dot }) => {
          const active = id === activeId;
          return (
            <button
              key={id}
              onClick={() => onSelect(id)}
              aria-label={label}
              aria-current={active ? "page" : undefined}
              className={`relative flex flex-col items-center gap-1 px-1.5 py-1.5 rounded-2xl min-w-[48px] min-h-[50px] flex-shrink-0 active:scale-95 transition-all duration-200 flopram-focus ${
                active ? t.text : "text-white/35 hover:text-white/65"
              }`}
            >
              <span className={`relative transition-transform duration-200 ${active ? "-translate-y-0.5" : ""}`}>
                <span className={active ? t.glow : ""}>
                  <Icon className="w-6 h-6" strokeWidth={active ? 2.2 : 1.7} />
                </span>
                {badge && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-gradient-to-br from-sky-400 to-brand-500 text-[#020409] text-[10px] font-bold flex items-center justify-center">
                    {badge}
                  </span>
                )}
                {dot && !badge && (
                  <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-ink-900" />
                )}
              </span>
              <span className={`relative text-[9px] leading-none whitespace-nowrap ${active ? "font-semibold" : "font-medium"}`}>
                {label}
              </span>
              <span
                aria-hidden
                className={`h-[3px] rounded-full transition-all duration-200 ${
                  active ? `w-3 ${t.bar}` : "w-0 bg-transparent"
                }`}
              />
            </button>
          );
        })}
      </div>
    </nav>
  );
}
