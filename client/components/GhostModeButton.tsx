"use client";

import { Ghost } from "lucide-react";
import { ghostApi } from "@/lib/api";

export default function GhostModeButton({ onOpen }: { onOpen: (roomId: string, code: string) => void }) {
  const createGhostRoom = async () => {
    try {
      const data: any = await ghostApi.create("My Secret Chat", 60);
      if (data.roomId) {
        onOpen(data.roomId, data.ghostToken || data.ghostCode);
      }
    } catch {
      alert("Failed to create ghost room");
    }
  };

  return (
    <button onClick={createGhostRoom} aria-label="Start anonymous Ghost Chat" title="Start anonymous Ghost Chat" className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/60 hover:text-white hover:bg-white/[0.12] active:scale-[0.96] transition-all">
      <Ghost className="w-4 h-4" />
    </button>
  );
}
