"use client";

import { WifiOff } from "lucide-react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";

/**
 * Global connectivity banner. When the device can't reach any network,
 * say so plainly instead of surfacing cryptic errors ("Unable to resolve
 * host", endless spinners). New messages stay queued in the composer and
 * sending resumes on reconnect.
 */
export default function OfflineBanner() {
  const online = useOnlineStatus();
  if (online) return null;
  return (
    <div className="fixed top-0 inset-x-0 z-toast flex items-center gap-2.5 px-4 py-2 bg-gradient-to-r from-[#7f1d1d] via-[#b91c1c] to-[#7f1d1d] text-white text-[13px] font-medium safe-area-top border-b border-white/10">
      <WifiOff className="w-4 h-4 flex-shrink-0" />
      <span className="flex-1 min-w-0 truncate">
        You&apos;re offline — check your connection. Messages will send when you&apos;re back.
      </span>
    </div>
  );
}
