"use client";

import { lazy, Suspense, useState } from "react";
import type { Channel, Chat, User } from "@/lib/types";

const CommunitiesPanel = lazy(() => import("@/components/CommunitiesPanel"));
const ChannelsPanel = lazy(() => import("@/components/ChannelsPanel"));
const StatusPanel = lazy(() => import("@/components/StatusPanel"));

type Segment = "communities" | "channels" | "updates";

const SEGMENTS: { id: Segment; label: string }[] = [
  { id: "communities", label: "Communities" },
  { id: "channels", label: "Channels" },
  { id: "updates", label: "Updates" },
];

function SegmentFallback() {
  return (
    <div className="flex-1 min-h-0 flex items-center justify-center">
      <div className="w-8 h-8 rounded-full border-2 border-white/10 border-t-sky-400 animate-spin" />
    </div>
  );
}

interface SpacesViewProps {
  users: User[];
  chats: Chat[];
  activeChannel: Channel | null;
  onSelectChat: (chat: any) => void;
  onSelectChannel: (ch: Channel | null) => void;
  onReplyToStatus: (
    statusUserId: string,
    statusUsername?: string,
    _statusId?: string,
    text?: string,
    preview?: string
  ) => void;
}

/**
 * Spaces — the unified entry for structured places: communities,
 * channels, and status updates. Thin segmented chrome; each segment
 * reuses its existing panel with behavior unchanged.
 */
export default function SpacesView({
  users,
  chats,
  activeChannel,
  onSelectChat,
  onSelectChannel,
  onReplyToStatus,
}: SpacesViewProps) {
  const [segment, setSegment] = useState<Segment>("communities");

  return (
    <div className="h-full min-h-0 flex flex-col">
      <div className="flex-shrink-0 px-5 pt-1 pb-3">
        <div
          role="tablist"
          aria-label="Spaces sections"
          className="flex rounded-full bg-surface border border-line-subtle p-1 gap-1"
        >
          {SEGMENTS.map((s) => (
            <button
              key={s.id}
              role="tab"
              aria-selected={segment === s.id}
              onClick={() => setSegment(s.id)}
              className={`flex-1 min-h-[36px] rounded-full text-[13px] font-semibold transition-all active:scale-[0.98] ${
                segment === s.id
                  ? "bg-white text-black shadow"
                  : "text-white/55 hover:text-ink-primary"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden">
        <Suspense fallback={<SegmentFallback />}>
          {segment === "communities" && (
            <CommunitiesPanel users={users} onSelectChat={onSelectChat} />
          )}
          {segment === "channels" && !activeChannel && (
            <ChannelsPanel users={users} onSelectChannel={onSelectChannel} />
          )}
          {segment === "updates" && (
            <StatusPanel chats={chats} onReplyToStatus={onReplyToStatus} />
          )}
        </Suspense>
      </div>
    </div>
  );
}
