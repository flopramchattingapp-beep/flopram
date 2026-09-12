"use client";

import { ReactNode, useEffect, useState } from "react";

interface PageTransitionProps {
  /** Re-mount + replay the transition whenever this changes (route, tab). */
  transitionKey: string | number;
  children: ReactNode;
  /** Subtle rise on desktop, same language everywhere. */
  animation?: "rise" | "fade-in" | "none";
  className?: string;
}

/**
 * Global page/tab transition: one motion language app-wide, remounting
 * on `transitionKey` change. Honors prefers-reduced-motion via CSS.
 */
export default function PageTransition({
  transitionKey,
  children,
  animation = "rise",
  className = "",
}: PageTransitionProps) {
  const [visibleKey, setVisibleKey] = useState(transitionKey);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (transitionKey === visibleKey) return;
    setLeaving(true);
    const t = setTimeout(() => {
      setVisibleKey(transitionKey);
      setLeaving(false);
    }, 90);
    return () => clearTimeout(t);
  }, [transitionKey, visibleKey]);

  if (animation === "none") return <div className={className}>{children}</div>;

  return (
    <div
      key={visibleKey}
      className={`${animation === "rise" ? "animate-rise" : "animate-fade-in"} ${className}`}
      style={leaving ? { opacity: 0, transition: "opacity 90ms ease-out" } : undefined}
    >
      {children}
    </div>
  );
}
