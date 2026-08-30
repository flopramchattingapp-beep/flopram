"use client";

import { ghostApi } from "@/lib/api";

export default function GhostModeButton({ onOpen }: { onOpen: (roomId: string, code: string) => void }) {
  const createGhostRoom = async () => {
    try {
      const data: any = await ghostApi.create("My Secret Chat", 60);
      if (data.roomId) {
        onOpen(data.roomId, data.ghostCode);
      }
    } catch {
      alert("❌ Failed to create ghost room");
    }
  };

  return (
    <button onClick={createGhostRoom} title="Start anonymous Ghost Chat" className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-sm hover:bg-white/[0.12] transition-colors">
      👻
    </button>
  );
}
