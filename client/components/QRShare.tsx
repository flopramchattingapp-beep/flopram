"use client";

import { useCallback } from "react";

interface QRShareProps {
  type: "group" | "user";
  id: string;
  name: string;
  inviteCode?: string;
}

export default function QRShare({ type, id, name, inviteCode }: QRShareProps) {
  const shareUrl = inviteCode
    ? `${window.location.origin}/join/${inviteCode}`
    : `${window.location.origin}/user/${id}`;

  const handleShare = useCallback(() => {
    if (navigator.share) {
      navigator.share({ title: `Join ${name} on Flopram`, url: shareUrl });
    } else {
      navigator.clipboard.writeText(shareUrl);
      alert("Link copied to clipboard!");
    }
  }, [shareUrl, name]);

  return (
    <button onClick={handleShare} className="flex items-center gap-2 px-4 py-2.5 bg-gray-800 hover:bg-gray-700 rounded-lg border border-gray-700 text-gray-200 text-sm transition-colors">
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" /></svg>
      Share Link
    </button>
  );
}
