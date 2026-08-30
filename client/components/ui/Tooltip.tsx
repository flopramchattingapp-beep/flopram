"use client";

import { useState, useRef, useEffect } from "react";

type TooltipProps = {
  content: string;
  children: React.ReactNode;
  side?: "top" | "bottom" | "left" | "right";
  delay?: number;
};

export default function Tooltip({ content, children, side = "top", delay = 300 }: TooltipProps) {
  const [visible, setVisible] = useState(false);
  const timer = useRef<NodeJS.Timeout | null>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const triggerRef = useRef<HTMLDivElement>(null);

  const show = () => {
    timer.current = setTimeout(() => setVisible(true), delay);
  };
  const hide = () => {
    if (timer.current) clearTimeout(timer.current);
    setVisible(false);
  };

  // close on scroll/escape
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && hide();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible]);

  const sideClasses: Record<string, string> = {
    top: "-top-1 left-1/2 -translate-x-1/2 -translate-y-full",
    bottom: "-bottom-1 left-1/2 -translate-x-1/2 translate-y-full",
    left: "left-0 top-1/2 -translate-x-full -translate-y-1/2 -ml-2",
    right: "right-0 top-1/2 translate-x-full -translate-y-1/2 ml-2",
  };

  return (
    <div
      ref={triggerRef}
      className="relative inline-flex group/tooltip"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children}
      <div
        role="tooltip"
        aria-hidden={!visible}
        className={`pointer-events-none absolute z-50 px-2.5 py-1.5 rounded-lg bg-[#1a1a1e] border border-white/10 text-white text-[11px] font-medium leading-none whitespace-nowrap shadow-xl shadow-black/30 transition-all duration-150 ${
          visible ? "opacity-100 scale-100" : "opacity-0 scale-95"
        } ${sideClasses[side]}`}
      >
        {content}
        <span
          aria-hidden
          className={`absolute w-2 h-2 bg-[#1a1a1e] border-white/10 rotate-45 ${
            side === "top"
              ? "left-1/2 -translate-x-1/2 -bottom-1 border-r border-b"
              : side === "bottom"
              ? "left-1/2 -translate-x-1/2 -top-1 border-l border-t"
              : side === "left"
              ? "top-1/2 -translate-y-1/2 -right-1 border-r border-t"
              : "top-1/2 -translate-y-1/2 -left-1 border-l border-b"
          }`}
        />
      </div>
    </div>
  );
}

// Simple wrapper for icon buttons - adds aria-label + tooltip in one
export function IconTip({
  tip,
  children,
  side,
}: {
  tip: string;
  children: React.ReactNode;
  side?: TooltipProps["side"];
}) {
  return (
    <Tooltip content={tip} side={side}>
      {children}
    </Tooltip>
  );
}
