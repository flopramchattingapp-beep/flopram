"use client";

import { ReactNode, useEffect, useState } from "react";
import { Timer } from "lucide-react";

interface DisappearingMessageProps {
  selfDestructAt?: string | null;
  children: ReactNode;
}

function formatRemaining(ms: number) {
  if (ms <= 0) return "deleting…";
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s left`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s left`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${m % 60}m left`;
  return `${Math.floor(h / 24)}d ${h % 24}h left`;
}

/**
 * Wrapper for self-destructing messages: live countdown chip above
 * the content. Renders children untouched when no timer is set.
 */
export default function DisappearingMessage({ selfDestructAt, children }: DisappearingMessageProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!selfDestructAt) return;
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, [selfDestructAt]);

  if (!selfDestructAt) return <>{children}</>;

  const remaining = new Date(selfDestructAt).getTime() - now;
  const urgent = remaining < 3600000;

  return (
    <div className="space-y-1">
      <div
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium tabular-nums border ${
          urgent
            ? "bg-red-500/10 border-red-500/25 text-red-400"
            : "bg-amber-500/10 border-amber-500/25 text-amber-400"
        }`}
        role="timer"
        aria-label={`Message self-destructs in ${formatRemaining(Math.max(remaining, 0))}`}
      >
        <Timer className="w-3 h-3" />
        {formatRemaining(remaining)}
      </div>
      <div className={urgent ? "opacity-80" : undefined}>{children}</div>
    </div>
  );
}
