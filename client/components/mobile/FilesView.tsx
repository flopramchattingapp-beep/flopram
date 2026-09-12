"use client";

import { useEffect, useState } from "react";
import { FileText } from "lucide-react";
import type { Chat } from "@/lib/types";
import { messagesApi } from "@/lib/api";
import { resolveMediaUrl } from "@/lib/media";
import { Skeleton } from "@/components/ui/Skeleton";

interface FilesViewProps {
  chats: Chat[];
  onSelectChat: (chat: Chat) => void;
}

interface MediaItem {
  id: string;
  chatId: string;
  chatName: string;
  fileUrl: string | null;
  fileName: string | null;
  type: string;
  createdAt: string;
}

const MAX_CHATS_SCANNED = 8;
const MAX_ITEMS = 60;

/**
 * Shared-files hub: recent attachments across the newest conversations.
 * Built from the existing per-chat media endpoint — no new backend.
 */
export default function FilesView({ chats, onSelectChat }: FilesViewProps) {
  const [items, setItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const recent = [...chats]
          .sort((a, b) => {
            const ta = a.lastMessage ? new Date(a.lastMessage.createdAt).getTime() : 0;
            const tb = b.lastMessage ? new Date(b.lastMessage.createdAt).getTime() : 0;
            return tb - ta;
          })
          .slice(0, MAX_CHATS_SCANNED);
        const settled = await Promise.all(
          recent.map(async (c) => {
            try {
              const media: any[] = await messagesApi.getMedia(c.id);
              return (Array.isArray(media) ? media : []).map((m: any) => ({
                id: m.id,
                chatId: c.id,
                chatName: c.name || c.members.map((m: any) => m.username ?? m.user?.username).filter(Boolean).slice(0, 2).join(", ") || "Chat",
                fileUrl: m.fileUrl || null,
                fileName: m.fileName || null,
                type: m.type || "file",
                createdAt: m.createdAt,
              }));
            } catch {
              return [];
            }
          })
        );
        if (cancelled) return;
        const flat = settled
          .flat()
          .filter((m) => m.fileUrl)
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
          .slice(0, MAX_ITEMS);
        setItems(flat);
      } catch {
        if (!cancelled) setItems([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [chats]);

  if (loading) {
    return (
      <div className="h-full min-h-0 overflow-hidden grid grid-cols-3 gap-2 p-4 content-start">
        {Array.from({ length: 9 }).map((_, i) => (
          <Skeleton key={i} className="aspect-square rounded-xl" shimmer />
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="h-full min-h-0 flex flex-col items-center justify-center gap-3 px-8 text-center">
        <span className="w-16 h-16 rounded-full bg-white/[0.05] border border-white/10 flex items-center justify-center">
          <FileText className="w-7 h-7 text-white/30" />
        </span>
        <p className="text-h4 text-white">No files yet</p>
        <p className="text-body-sm text-white/40">Photos, videos and documents you share will gather here.</p>
      </div>
    );
  }

  return (
    <div className="h-full min-h-0 overflow-y-auto overscroll-contain p-3">
      <div className="grid grid-cols-3 gap-2">
        {items.map((m) => {
          const chat = chats.find((c) => c.id === m.chatId);
          return (
            <button
              key={m.id}
              onClick={() => chat && onSelectChat(chat)}
              className="group relative aspect-square rounded-xl overflow-hidden bg-white/[0.04] border border-white/[0.06] active:scale-[0.98] transition-transform"
              aria-label={`${m.fileName || "Shared file"} in ${m.chatName}`}
            >
              {m.type === "image" ? (
                <img
                  src={resolveMediaUrl(m.fileUrl)}
                  alt=""
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="w-full h-full flex flex-col items-center justify-center gap-1.5 p-2">
                  <FileText className="w-6 h-6 text-white/40" />
                  <span className="text-[10px] text-white/50 truncate w-full text-center">
                    {m.fileName || m.type}
                  </span>
                </span>
              )}
              <span className="absolute inset-x-0 bottom-0 px-1.5 py-1 bg-gradient-to-t from-black/70 to-transparent text-[10px] text-white/80 truncate text-left">
                {m.chatName}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
