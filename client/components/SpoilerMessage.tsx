"use client";

import { useState } from "react";

interface SpoilerMessageProps {
  children: React.ReactNode;
}

export default function SpoilerMessage({ children }: SpoilerMessageProps) {
  const [revealed, setRevealed] = useState(false);
  return (
    <span onClick={() => setRevealed(true)} className={`cursor-pointer transition-all ${revealed ? "" : "blur-sm select-none bg-gray-700 rounded px-0.5 hover:blur-[2px]"}`}>
      {children}
    </span>
  );
}
