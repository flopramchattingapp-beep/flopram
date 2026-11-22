"use client";

import { useState, useEffect } from "react";
import { StatusGroup, Chat } from "@/lib/types";
import { statusApi, groupStatusApi, requestErrorMessage } from "@/lib/api";
import { resolveMediaUrl } from "@/lib/media";
import { useAuth } from "@/hooks/useAuth";
import { readCache, writeCache } from "@/lib/offlineCache";
import StatusViewer from "./StatusViewer";
import StatusCreator from "./StatusCreator";

interface StatusPanelProps {
  chats?: Chat[];
  onViewerChange?: (open: boolean) => void;
  onReplyToStatus?: (
    statusUserId: string,
    statusUsername: string,
    statusId?: string,
    text?: string,
    preview?: string
  ) => void;
}

export default function StatusPanel({ chats, onReplyToStatus, onViewerChange }: StatusPanelProps) {
  const { user } = useAuth();
  const [groups, setGroups] = useState<StatusGroup[]>([]);
  const [viewQueue, setViewQueue] = useState<StatusGroup[] | null>(null);
  const [viewStart, setViewStart] = useState(0);
  const [showCreator, setShowCreator] = useState(false);
  const [activeTab, setActiveTab] = useState<"recent" | "groups">("recent");
  const [groupStatuses, setGroupStatuses] = useState<Record<string, any[]>>({});
  const [statusesLoading, setStatusesLoading] = useState(true);
  const [groupsLoading, setGroupsLoading] = useState(false);
  const [loadError, setLoadError] = useState("");

  const loadStatuses = async () => {
    setStatusesLoading(true);
    setLoadError("");
    try {
      const data = await statusApi.list();
      setGroups(data);
      // Cache the last good feed so statuses open offline like chats do.
      writeCache(user?.id, "statuses", data);
    } catch (error) {
      const cached = readCache<StatusGroup[]>(user?.id, "statuses");
      if (cached && cached.length > 0) setGroups(cached);
      setLoadError(requestErrorMessage(error, "Could not load status updates."));
    } finally {
      setStatusesLoading(false);
    }
  };
  const loadGroupStatuses = async () => {
    if (!chats) return;
    setGroupsLoading(true);
    setLoadError("");
    const groupChats = chats.filter((c) => c.isGroup);
    const result: Record<string, any[]> = {};
    const responses = await Promise.allSettled(
      groupChats.map(async (chat) => ({ chatId: chat.id, statuses: await groupStatusApi.list(chat.id) })),
    );
    const failed = responses.find((response) => response.status === "rejected");
    for (const response of responses) {
      if (response.status === "fulfilled" && response.value.statuses.length > 0) {
        result[response.value.chatId] = response.value.statuses;
      }
    }
    setGroupStatuses(result);
    if (failed?.status === "rejected") {
      setLoadError(requestErrorMessage(failed.reason, "Could not load group status updates."));
    }
    setGroupsLoading(false);
  };

  useEffect(() => {
    // Offline-first: paint the cached status feed instantly, then refresh.
    const cached = readCache<StatusGroup[]>(user?.id, "statuses");
    if (cached && cached.length > 0) {
      setGroups(cached);
      setStatusesLoading(false);
    }
    loadStatuses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);
  useEffect(() => { if (activeTab === "groups") loadGroupStatuses(); }, [activeTab, chats]);

  const myStatus = groups.find((g) => g.userId === user?.id);
  const otherGroups = groups.filter((g) => g.userId !== user?.id);

  useEffect(() => {
    onViewerChange?.(viewQueue !== null);
    return () => onViewerChange?.(false);
  }, [viewQueue, onViewerChange]);

  const openQueue = (queue: StatusGroup[], start: number) => {
    setViewQueue(queue);
    setViewStart(start);
  };
  const closeViewer = () => {
    setViewQueue(null);
    loadStatuses();
    if (activeTab === "groups") void loadGroupStatuses();
  };
  const handleDeleteStatus = (statusId: string) => {
    setGroups((prev) =>
      prev
        .map((g) => ({ ...g, statuses: g.statuses.filter((s) => s.id !== statusId) }))
        .filter((g) => g.statuses.length > 0)
    );
    setGroupStatuses((prev) => {
      const next: Record<string, any[]> = {};
      for (const [chatId, list] of Object.entries(prev)) {
        const remaining = list.filter((s: any) => s.id !== statusId);
        if (remaining.length > 0) next[chatId] = remaining;
      }
      return next;
    });
    setViewQueue((prev) =>
      prev
        ? prev
            .map((g) => ({ ...g, statuses: g.statuses.filter((s) => s.id !== statusId) }))
            .filter((g) => g.statuses.length > 0)
        : prev
    );
  };

  const formatTime = (dateStr: string) => {
    const d = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - d.getTime();
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
    return d.toLocaleDateString();
  };
  const groupChatsWithStatuses = chats?.filter((c) => c.isGroup && groupStatuses[c.id]?.length > 0) || [];

  return (
    <>
      <div className="w-full max-w-2xl mx-auto h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <div className="px-4 pt-4 pb-3 border-b border-white/[0.06] bg-[#050508]/80 backdrop-blur-xl">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[18px] font-semibold tracking-tight text-white">Status</h2>
              <p className="text-xs text-white/40 mt-0.5">{otherGroups.length} updates • {groupChatsWithStatuses.length} groups</p>
            </div>
            <button onClick={() => setShowCreator(true)} className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center hover:bg-white/90 active:scale-[0.96] shadow-sm transition-all" title="New status">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
            </button>
          </div>
          <div className="mt-3 flex gap-1 p-1 rounded-full bg-white/[0.04] border border-white/[0.06] w-fit">
            <button onClick={() => setActiveTab("recent")} className={`px-4 py-1.5 rounded-full text-xs font-medium transition-all ${activeTab === "recent" ? "bg-white text-black shadow-sm" : "text-white/50 hover:text-white"}`}>Recent</button>
            <button onClick={() => setActiveTab("groups")} className={`px-4 py-1.5 rounded-full text-xs font-medium transition-all ${activeTab === "groups" ? "bg-white text-black shadow-sm" : "text-white/50 hover:text-white"}`}>Groups</button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto">
          {loadError && (
            <div role="alert" className="mx-3 mt-3 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-400/20 text-rose-200 text-xs flex items-center justify-between gap-3">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => activeTab === "groups" ? void loadGroupStatuses() : void loadStatuses()}
                className="font-semibold underline underline-offset-2 flex-shrink-0"
              >
                Retry
              </button>
            </div>
          )}
          {activeTab === "recent" ? (
            <>
              {statusesLoading && <p className="px-4 py-6 text-center text-xs text-white/40">Loading updates…</p>}
              <button onClick={() => (myStatus && myStatus.statuses.length > 0 ? openQueue([myStatus], 0) : setShowCreator(true))} className="w-full px-3 py-1.5 text-left group">
                <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/[0.04] border border-white/[0.06] group-hover:bg-white/[0.06] group-hover:border-white/10 transition-colors">
                  <div className="relative flex-shrink-0">
                    <div className="w-12 h-12 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-sm font-bold text-white overflow-hidden">
                      {user?.username?.charAt(0).toUpperCase()}
                    </div>
                    <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-white text-black border-2 border-[#050508] flex items-center justify-center shadow-sm">
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" /></svg>
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-white">My status</p>
                    <p className="text-xs text-white/40">{myStatus ? `${myStatus.statuses.length} update${myStatus.statuses.length > 1 ? "s" : ""} • tap to view` : "Tap to add status update"}</p>
                  </div>
                  {myStatus && myStatus.statuses.length > 0 && (
                    <button onClick={(e) => { e.stopPropagation(); setShowCreator(true); }} className="w-7 h-7 rounded-full bg-white text-black flex items-center justify-center hover:bg-white/90">
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
                    </button>
                  )}
                </div>
              </button>

              {otherGroups.length > 0 && <div className="px-4 pt-4 pb-2 flex items-center gap-2"><span className="w-1 h-1 rounded-full bg-emerald-500" /><span className="text-[11px] tracking-[0.14em] uppercase font-semibold text-white/30">Recent updates</span></div>}

              {otherGroups.map((group, idx) => (
                <button key={group.userId} onClick={() => openQueue(otherGroups, idx)} className="w-full px-3 py-1 text-left group">
                  <div className="flex items-center gap-3 p-2.5 rounded-2xl hover:bg-white/[0.04] border border-transparent hover:border-white/[0.06] transition-colors">
                    <div className={`w-12 h-12 rounded-full p-[2px] flex-shrink-0 ${group.allViewed ? "bg-white/10" : "bg-gradient-to-br from-emerald-400 via-green-500 to-teal-600"}`}>
                      <div className="w-full h-full rounded-full bg-[#050508] p-[2px]">
                        <div className="w-full h-full rounded-full bg-white/[0.06] flex items-center justify-center overflow-hidden">
                          {group.user.avatar ? <img src={resolveMediaUrl(group.user.avatar)} alt="" className="w-full h-full object-cover" /> : <span className="text-white text-xs font-bold">{group.user.username.charAt(0).toUpperCase()}</span>}
                        </div>
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-white truncate">{group.user.username}</p>
                      <p className="text-xs text-white/40 truncate">{group.statuses.length} update{group.statuses.length > 1 ? "s" : ""} • {formatTime(group.statuses[0].createdAt)}</p>
                    </div>
                    {!group.allViewed && <span className="w-2 h-2 rounded-full bg-emerald-500 flex-shrink-0" />}
                  </div>
                </button>
              ))}

              {otherGroups.length === 0 && (
                <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
                  <div className="w-14 h-14 rounded-full bg-white/[0.04] border border-white/[0.06] flex items-center justify-center mb-3">
                    <svg className="w-6 h-6 text-white/20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                  </div>
                  <p className="text-white/60 text-sm">No recent updates</p>
                  <p className="text-white/30 text-xs mt-1">Status updates from contacts appear here</p>
                </div>
              )}
            </>
          ) : (
            <>
              {groupsLoading ? (
                <p className="px-4 py-8 text-center text-xs text-white/40">Loading group updates…</p>
              ) : groupChatsWithStatuses.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
                  <div className="w-14 h-14 rounded-full bg-white/[0.04] border border-white/[0.06] flex items-center justify-center mb-3">
                    <svg className="w-6 h-6 text-white/20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                  </div>
                  <p className="text-white/60 text-sm">No group statuses</p>
                  <p className="text-white/30 text-xs mt-1">Group updates will show here</p>
                </div>
              ) : (
                <div className="p-2 space-y-1">
                  {groupChatsWithStatuses.map((chat) => {
                    const statuses = groupStatuses[chat.id] || [];
                    const authorUser = statuses[0]?.user;
                    const convertedGroup: StatusGroup = {
                      userId: authorUser?.id || "",
                      user: authorUser || { id: "", username: "Unknown", avatar: "" },
                      statuses: statuses.map((s: any) => ({ ...s, userId: s.userId || s.user?.id || "", _count: { views: 0 }, viewed: false, _groupChatId: chat.id })),
                      allViewed: false,
                    };
                    return (
                      <button key={chat.id} onClick={() => openQueue([convertedGroup], 0)} className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-white/[0.04] border border-transparent hover:border-white/[0.06] text-left transition-colors">
                        <div className="w-11 h-11 rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center text-sm font-bold text-white flex-shrink-0">{chat.name?.charAt(0).toUpperCase() || "G"}</div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-white truncate">{chat.name || "Group"}</p>
                          <p className="text-xs text-white/40">{statuses.length} update{statuses.length > 1 ? "s" : ""} • {authorUser?.username || ""}</p>
                        </div>
                        <span className="w-2 h-2 rounded-full bg-violet-500" />
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {viewQueue && (
        <StatusViewer
          groups={viewQueue}
          startGroupIndex={viewStart}
          startIndex={0}
          onClose={closeViewer}
          onViewed={loadStatuses}
          currentUserId={user?.id}
          onDeleteStatus={(_gIdx, statusId) => handleDeleteStatus(statusId)}
          onReplyToStatus={(userId, username, statusId, text, preview) => {
            closeViewer();
            onReplyToStatus?.(userId, username, statusId, text, preview);
          }}
        />
      )}
      {showCreator && <StatusCreator onCreated={() => { setShowCreator(false); loadStatuses(); }} onClose={() => setShowCreator(false)} />}
    </>
  );
}
