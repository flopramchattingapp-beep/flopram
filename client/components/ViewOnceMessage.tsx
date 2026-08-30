"use client";

import { useState } from "react";
import { messagesApi } from "@/lib/api";

interface ViewOnceMessageProps {
  messageId: string;
  fileUrl?: string | null;
  text?: string | null;
  type: string;
  isOwn: boolean;
  viewedAt?: string | null;
  children: React.ReactNode;
  onViewed?: () => void;
}

export default function ViewOnceMessage({
  messageId,
  text,
  type,
  isOwn,
  viewedAt,
  children,
  onViewed,
}: ViewOnceMessageProps) {
  const [revealed, setRevealed] = useState(!!viewedAt);
  const [viewed, setViewed] = useState(!!viewedAt);

  const handleReveal = async () => {
    if (viewed || revealed) return;
    setRevealed(true);
    try {
      await messagesApi.viewOnce(messageId);
      setViewed(true);
      onViewed?.();
    } catch {
      // ignore
    }
  };

  if (isOwn) {
    return <>{children}</>;
  }

  if (viewed) {
    return (
      <div className="px-4 py-3 text-center text-sm text-gray-400 bg-gray-700/50 rounded-lg">
        <svg className="w-6 h-6 mx-auto mb-1 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
        </svg>
        <span>View-once media opened</span>
      </div>
    );
  }

  if (!revealed) {
    return (
      <button
        onClick={handleReveal}
        className="px-4 py-3 text-center text-sm text-gray-300 bg-gray-700/50 rounded-lg hover:bg-gray-700 transition-colors w-full cursor-pointer"
      >
        <svg className="w-6 h-6 mx-auto mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
        </svg>
        <span>Tap to view once</span>
      </button>
    );
  }

  return <>{children}</>;
}