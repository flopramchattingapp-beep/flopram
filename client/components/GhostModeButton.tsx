"use client";

import { Ghost } from "lucide-react";
import { ghostApi, requestErrorMessage } from "@/lib/api";

export default function GhostModeButton({ onOpen }: { onOpen: (roomId: string, code: string) => void }) {
  const createGhostRoom = async () => {
    try {
      const data: any = await ghostApi.create("My Secret Chat", 60);
      if (data.roomId) {
        onOpen(data.roomId, data.ghostToken || data.ghostCode);
      }
    } catch (error) {
      alert(requestErrorMessage(error, "Could not create a ghost room."));
    }
  };

  return (
    <button onClick={createGhostRoom} aria-label="Ghost Mode" title="Ghost Mode" className="w-11 h-11 rounded-full bg-white/[0.05] border border-white/10 flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 hover:border-violet-300/30 active:scale-95 transition-all flopram-focus flex-shrink-0">
      <Ghost className="w-5 h-5" />
    </button>
  );
}
