"use client";

import { ReactNode } from "react";

interface ArchiveFogProps {
  children: ReactNode;
  messageAge: number;
  zoneDuration: number;
}

export default function ArchiveFog({ children, messageAge, zoneDuration }: ArchiveFogProps) {
  if (zoneDuration === Infinity || zoneDuration === 0) {
    return <>{children}</>;
  }

  const midpoint = zoneDuration * 0.5;

  if (messageAge < midpoint) {
    return <>{children}</>;
  }

  if (messageAge >= zoneDuration) {
    return (
      <div className="relative">
        <div
          style={{
            filter: "blur(8px) grayscale(1)",
            opacity: 0.2,
          }}
        >
          {children}
        </div>
        <div className="absolute inset-0 flex items-center justify-center bg-black/30 rounded-lg">
          <button className="flex items-center gap-2 px-4 py-2 bg-gray-800/90 border border-gray-600 rounded-lg text-sm text-white hover:bg-gray-700 transition-colors">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
            </svg>
            Tap to defog
          </button>
        </div>
      </div>
    );
  }

  const progress = (messageAge - midpoint) / midpoint;
  const blurAmount = progress * 4;
  const opacity = 1 - progress * 0.4;

  return (
    <div
      style={{
        filter: `blur(${blurAmount}px)`,
        opacity,
      }}
    >
      {children}
    </div>
  );
}
