"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { StatusGroup } from "@/lib/types";
import { X, Eye, Send, Heart, Trash2, ChevronLeft, ChevronRight, Volume2, VolumeX } from "lucide-react";
import { statusApi, groupStatusApi } from "@/lib/api";
import { resolveMediaUrl } from "@/lib/media";
import { enterImmersive, exitImmersive } from "@/lib/keepAlive";

interface StatusViewerProps {
  groups: StatusGroup[];
  startGroupIndex?: number;
  startIndex?: number;
  onClose: () => void;
  onViewed: () => void;
  onGroupChange?: (index: number) => void;
  onDeleteStatus?: (groupIndex: number, statusId: string) => void;
  currentUserId?: string;
  onReplyToStatus?: (
    statusUserId: string,
    statusUsername: string,
    statusId: string,
    text: string,
    preview: string
  ) => void;
}

const DURATION = 5000;

function previewOf(s: { text: string | null; mediaType: string | null }) {
  if (s.text) return s.text.slice(0, 120);
  if (s.mediaType === "video") return "[Video]";
  if (s.mediaType === "image") return "[Photo]";
  return "[Status]";
}

export default function StatusViewer({
  groups: initialGroups,
  startGroupIndex = 0,
  startIndex = 0,
  onClose,
  onViewed,
  onGroupChange,
  onDeleteStatus,
  currentUserId,
  onReplyToStatus,
}: StatusViewerProps) {
  const [queue, setQueue] = useState<StatusGroup[]>(initialGroups);
  const [gIdx, setGIdx] = useState(startGroupIndex);
  const [currentIndex, setCurrentIndex] = useState(startIndex);
  const [elapsed, setElapsed] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [viewers, setViewers] = useState<any[]>([]);
  const [showViewers, setShowViewers] = useState(false);
  const [loadingViewers, setLoadingViewers] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [likeBusy, setLikeBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // Real media duration for video statuses (a 30s clip used to be cut off
  // after the fixed 5s slide timer). Photos/text keep the 5s default.
  const [videoDuration, setVideoDuration] = useState<number | null>(null);
  const [videoMuted, setVideoMuted] = useState(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const group = queue[gIdx];
  const currentStatus = group?.statuses[currentIndex];
  const isOwnStatus = !!(currentUserId && currentStatus && currentStatus.userId === currentUserId);

  const markViewed = useCallback(async (statusId: string) => {
    try {
      await statusApi.view(statusId);
    } catch {}
  }, []);

  // Immersive mode: statuses cover the WHOLE screen — hide the Android
  // system nav/status bars while the viewer is open, restore on close.
  useEffect(() => {
    enterImmersive();
    return () => exitImmersive();
  }, []);

  const advance = useCallback((nextG: number, nextI: number, done: boolean) => {
    setElapsed(0);
    setVideoDuration(null);
    setShowViewers(false);
    setReplyText("");
    if (done) {
      onViewed();
      onClose();
    } else {
      if (nextG !== gIdx) {
        setGIdx(nextG);
        onGroupChange?.(nextG);
      }
      setCurrentIndex(nextI);
    }
  }, [gIdx, onClose, onViewed, onGroupChange]);

  const goNext = useCallback(() => {
    if (!group) return;
    if (currentIndex < group.statuses.length - 1) {
      advance(gIdx, currentIndex + 1, false);
    } else if (gIdx < queue.length - 1) {
      advance(gIdx + 1, 0, false);
    } else {
      advance(gIdx, currentIndex, true);
    }
  }, [group, currentIndex, gIdx, queue.length, advance]);

  const goPrev = useCallback(() => {
    if (currentIndex > 0) {
      advance(gIdx, currentIndex - 1, false);
    } else if (gIdx > 0) {
      const prevLen = queue[gIdx - 1]?.statuses.length || 1;
      advance(gIdx - 1, prevLen - 1, false);
    }
  }, [currentIndex, gIdx, queue, advance]);

  // Progress driver: only ticks while unpaused; advancing is a separate effect.
  // Uses the real clip length for videos, 5s for photos/text.
  const activeDuration =
    currentStatus?.mediaType === "video" && videoDuration ? videoDuration : DURATION;
  useEffect(() => {
    if (!currentStatus || isPaused) return;
    const total = currentStatus.mediaType === "video" && videoDuration ? videoDuration : DURATION;
    const iv = setInterval(() => {
      setElapsed((e) => Math.min(e + 50, total));
    }, 50);
    return () => clearInterval(iv);
  }, [currentStatus?.id, currentStatus?.mediaType, gIdx, isPaused, videoDuration]);

  useEffect(() => {
    if (elapsed >= activeDuration) goNext();
  }, [elapsed, activeDuration, goNext]);

  // Keep the video in sync with press-to-pause and resume failed autoplay
  // (Android WebView can reject autoplay — that left statuses black).
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (isPaused) v.pause();
    else void v.play().catch(() => {});
  }, [isPaused, currentStatus?.id]);

  // Per-status side effects: mark viewed, reset like state.
  useEffect(() => {
    if (!currentStatus) return;
    markViewed(currentStatus.id);
    setLiked(!!(currentStatus as any).liked);
    setLikeCount(currentStatus._count?.likes || 0);
  }, [currentStatus?.id, markViewed]);

  const loadViewers = useCallback(async (statusId: string) => {
    setLoadingViewers(true);
    try {
      const data = await statusApi.views(statusId);
      setViewers(Array.isArray(data) ? data : []);
    } catch {}
    setLoadingViewers(false);
  }, []);

  const handleViewCountClick = useCallback(async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (showViewers) {
      setShowViewers(false);
      setIsPaused(false);
      return;
    }
    if (currentStatus) {
      setIsPaused(true);
      await loadViewers(currentStatus.id);
      setShowViewers(true);
    }
  }, [showViewers, currentStatus, loadViewers]);

  const closeViewers = useCallback(() => {
    setShowViewers(false);
    if (!replyText.trim()) setIsPaused(false);
  }, [replyText]);

  const handleLike = useCallback(async () => {
    if (!currentStatus || likeBusy) return;
    setLikeBusy(true);
    const prevLiked = liked;
    const prevCount = likeCount;
    setLiked(!prevLiked);
    setLikeCount(prevCount + (prevLiked ? -1 : 1));
    try {
      const res = await statusApi.like(currentStatus.id);
      setLiked(!!res.liked);
      setLikeCount(typeof res.count === "number" ? res.count : prevCount);
      setQueue((prev) => prev.map((g, gi) => gi !== gIdx ? g : {
        ...g,
        statuses: g.statuses.map((s) => s.id === currentStatus.id
          ? { ...s, liked: !!res.liked, _count: { views: s._count?.views || 0, likes: typeof res.count === "number" ? res.count : (s._count?.likes || 0) } }
          : s),
      }));
    } catch {
      setLiked(prevLiked);
      setLikeCount(prevCount);
    } finally {
      setLikeBusy(false);
    }
  }, [currentStatus, likeBusy, liked, likeCount, gIdx]);

  const handleDelete = useCallback(async () => {
    if (!currentStatus || deleting) return;
    if (typeof window !== "undefined" && !window.confirm("Delete this status update?")) return;
    setDeleting(true);
    try {
      // Group statuses live under /group-statuses, personal ones under /statuses.
      // StatusPanel tags converted group entries with _groupChatId.
      const groupChatId = (currentStatus as any)._groupChatId as string | undefined;
      if (groupChatId) await groupStatusApi.remove(currentStatus.id);
      else await statusApi.remove(currentStatus.id);
      onDeleteStatus?.(gIdx, currentStatus.id);
      const next = queue
        .map((g, gi) => gi !== gIdx ? g : { ...g, statuses: g.statuses.filter((s) => s.id !== currentStatus.id) })
        .filter((g) => g.statuses.length > 0);
      if (next.length === 0) {
        setQueue(next);
        onViewed();
        onClose();
        return;
      }
      const safeG = Math.min(gIdx, next.length - 1);
      const safeI = Math.min(currentIndex, next[safeG].statuses.length - 1);
      setQueue(next);
      if (safeG !== gIdx) {
        setGIdx(safeG);
        onGroupChange?.(safeG);
      }
      setCurrentIndex(Math.max(safeI, 0));
      setElapsed(0);
    } catch {
    } finally {
      setDeleting(false);
    }
  }, [currentStatus, deleting, gIdx, currentIndex, queue, onDeleteStatus, onViewed, onClose, onGroupChange]);

  const handleSendReply = useCallback(() => {
    const text = replyText.trim();
    if (!text || !currentStatus || !group) return;
    onReplyToStatus?.(group.userId, group.user.username, currentStatus.id, text, previewOf(currentStatus));
    setReplyText("");
    setIsPaused(false);
    // Keep the full-screen status viewer open after replying; the message
    // is delivered with its quoted status snapshot in the recipient's chat.
  }, [replyText, currentStatus, group, onReplyToStatus]);

  const formatTime = (dateStr: string) => {
    const d = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - d.getTime();
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
    return d.toLocaleDateString();
  };

  if (!group || !currentStatus) return null;

  const viewCount = currentStatus._count?.views || 0;
  const progress = Math.min((elapsed / activeDuration) * 100, 100);

  return (
    <div className="fixed inset-0 z-50 bg-black flex items-center justify-center" onClick={onClose}>
      <div
        className="relative w-full h-full overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="w-full h-full flex items-center justify-center"
          style={{ backgroundColor: currentStatus.mediaUrl ? "#000" : currentStatus.backgroundColor }}
        >
          {currentStatus.mediaUrl ? (
            currentStatus.mediaType === "video" ? (
              <video
                key={currentStatus.id}
                ref={videoRef}
                src={resolveMediaUrl(currentStatus.mediaUrl)}
                className="w-full h-full object-contain"
                autoPlay
                muted={videoMuted}
                playsInline
                onLoadedMetadata={(e) => {
                  const d = e.currentTarget.duration;
                  if (Number.isFinite(d) && d > 0) {
                    // Cap at 60s so a corrupt duration can't stall the queue.
                    setVideoDuration(Math.min(d * 1000, 60_000));
                  }
                }}
                onCanPlay={(e) => {
                  if (!isPaused) void e.currentTarget.play().catch(() => {});
                }}
              />
            ) : (
              <img src={resolveMediaUrl(currentStatus.mediaUrl)} alt="" className="w-full h-full object-contain" />
            )
          ) : (
            <p className="text-white text-xl text-center px-8 font-medium break-words [overflow-wrap:anywhere]">{currentStatus.text}</p>
          )}
        </div>

        <div className="absolute top-0 left-0 right-0 p-3 flex gap-1">
          {group.statuses.map((_, i) => (
            <div key={i} className="flex-1 h-0.5 bg-white/30 rounded-full overflow-hidden">
              <div
                className="h-full bg-white rounded-full"
                style={{
                  width: i < currentIndex ? "100%" : i === currentIndex ? `${progress}%` : "0%",
                }}
              />
            </div>
          ))}
        </div>

        <div className="absolute top-6 left-0 right-0 flex items-center px-4 gap-3">
          <div className="w-8 h-8 rounded-full bg-green-600 flex items-center justify-center text-white text-xs font-bold flex-shrink-0 overflow-hidden">
            {group.user.avatar ? (
              <img src={resolveMediaUrl(group.user.avatar)} alt="" className="w-full h-full rounded-full object-cover" />
            ) : (
              group.user.username.charAt(0).toUpperCase()
            )}
          </div>
          <span className="text-white text-sm font-medium truncate">{group.user.username}</span>
          <span className="text-white/60 text-xs flex-shrink-0">{formatTime(currentStatus.createdAt)}</span>
          {queue.length > 1 && (
            <span className="text-white/40 text-[11px] tabular-nums flex-shrink-0">{gIdx + 1}/{queue.length}</span>
          )}
          <span className="ml-auto flex items-center gap-1">
            {isOwnStatus && (
              <button
                onClick={(e) => { e.stopPropagation(); handleDelete(); }}
                disabled={deleting}
                aria-label="Delete status"
                title="Delete status"
                className="p-1.5 rounded-full text-white/70 hover:text-red-400 hover:bg-white/10 transition-colors disabled:opacity-50"
              >
                <Trash2 className="w-5 h-5" />
              </button>
            )}
            <button onClick={onClose} className="p-1 rounded-full text-white hover:bg-white/10" aria-label="Close">
              <X className="w-6 h-6" />
            </button>
          </span>
        </div>

        {currentStatus.mediaType === "video" && (
          <button type="button" onClick={(e) => { e.stopPropagation(); const nextMuted = !videoMuted; setVideoMuted(nextMuted); const video = videoRef.current; if (video) { video.muted = nextMuted; if (!nextMuted) void video.play().catch(() => {}); } }} className="absolute top-16 right-4 z-20 p-2.5 rounded-full bg-black/55 text-white border border-white/15" aria-label={videoMuted ? "Turn video sound on" : "Mute video"} title={videoMuted ? "Turn sound on" : "Mute video"}>
            {videoMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>
        )}

        {queue.length > 1 && (
          <>
            {gIdx > 0 || currentIndex > 0 ? (
              <button
                className="absolute left-2 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-black/40 text-white/70 hover:text-white flex items-center justify-center"
                onClick={(e) => { e.stopPropagation(); goPrev(); }}
                aria-label="Previous"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            ) : null}
            <button
              className="absolute right-2 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-black/40 text-white/70 hover:text-white flex items-center justify-center"
              onClick={(e) => { e.stopPropagation(); goNext(); }}
              aria-label="Next"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}

        <button
          className="absolute inset-y-0 left-0 w-1/3 cursor-pointer opacity-0"
          onClick={(e) => { e.stopPropagation(); goPrev(); }}
          onMouseDown={() => setIsPaused(true)}
          onMouseUp={() => setIsPaused(false)}
          onTouchStart={() => setIsPaused(true)}
          onTouchEnd={() => setIsPaused(false)}
          aria-label="Previous status"
        />
        <button
          className="absolute inset-y-0 right-0 w-1/3 cursor-pointer opacity-0"
          onClick={(e) => { e.stopPropagation(); goNext(); }}
          onMouseDown={() => setIsPaused(true)}
          onMouseUp={() => setIsPaused(false)}
          onTouchStart={() => setIsPaused(true)}
          onTouchEnd={() => setIsPaused(false)}
          aria-label="Next status"
        />

        <div className="absolute bottom-0 left-0 right-0">
          {currentStatus.text && currentStatus.mediaUrl && (
            <div className="bg-black/50 rounded-lg p-2 mx-4 mb-2">
              <p className="text-white text-sm text-center">{currentStatus.text}</p>
            </div>
          )}

          {isOwnStatus && (
            <div className="bg-gradient-to-t from-black/80 to-transparent px-4 pb-3">
              <button
                onClick={handleViewCountClick}
                className="flex items-center gap-2 px-3 py-1.5 bg-white/10 hover:bg-white/20 rounded-full transition-colors"
              >
                <Eye className="w-4 h-4 text-white" />
                <span className="text-white text-xs font-medium">
                  {loadingViewers ? "Loading..." : `${viewCount} ${viewCount === 1 ? "view" : "views"}`}
                </span>
              </button>
            </div>
          )}

          {showViewers && isOwnStatus && (
            <div className="absolute bottom-14 left-0 right-0 bg-gray-950/95 backdrop-blur-sm border-t border-gray-800 max-h-[45vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}>
              <div className="sticky top-0 bg-gray-950/95 p-3 border-b border-gray-800 flex items-center justify-between">
                <span className="text-white text-sm font-semibold">Viewed by {viewers.length}</span>
                <button onClick={(e) => { e.stopPropagation(); closeViewers(); }}
                  className="text-gray-400 hover:text-white" aria-label="Close viewers">
                  <X className="w-5 h-5" />
                </button>
              </div>
              {viewers.length === 0 ? (
                <p className="text-gray-500 text-xs text-center py-4">No views yet</p>
              ) : (
                viewers.map((v: any) => (
                  <div key={v.id} className="flex items-center gap-3 px-3 py-2 hover:bg-gray-800/50 transition-colors">
                    <div className="w-8 h-8 rounded-full bg-green-600 flex items-center justify-center text-white text-xs font-bold flex-shrink-0 overflow-hidden">
                      {v.user.avatar ? (
                        <img src={resolveMediaUrl(v.user.avatar)} alt="" className="w-full h-full object-cover" />
                      ) : (
                        v.user.username.charAt(0).toUpperCase()
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <span className="text-white text-sm">{v.user.username}</span>
                    </div>
                    <span className="text-gray-500 text-[10px] flex-shrink-0">{formatTime(v.createdAt)}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {!isOwnStatus && (
          <div className="absolute bottom-0 left-0 right-0 bg-black/60 p-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2">
              <button
                onClick={handleLike}
                disabled={likeBusy}
                aria-label={liked ? "Unlike status" : "Like status"}
                title={liked ? "Unlike" : "Like"}
                className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 transition-all active:scale-95 disabled:opacity-50 ${
                  liked ? "bg-red-500/20 text-red-500" : "bg-white/10 text-white hover:bg-white/20"
                }`}
              >
                <Heart className="w-5 h-5" fill={liked ? "currentColor" : "none"} />
              </button>
              <input
                type="text"
                value={replyText}
                onChange={(e) => { setReplyText(e.target.value); setIsPaused(true); }}
                onFocus={() => setIsPaused(true)}
                onBlur={() => { if (!replyText.trim() && !showViewers) setIsPaused(false); }}
                onKeyDown={(e) => { if (e.key === "Enter" && replyText.trim()) handleSendReply(); }}
                placeholder={`Reply to ${group.user.username}'s status...`}
                className="flex-1 min-w-0 px-3 py-2 bg-white/10 text-white rounded-full text-sm placeholder:text-white/40 focus:outline-none focus:bg-white/20"
              />
              {replyText.trim() && (
                <button
                  onClick={handleSendReply}
                  aria-label="Send reply"
                  className="p-2 bg-green-600 text-white rounded-full hover:bg-green-500 transition-colors flex-shrink-0"
                >
                  <Send className="w-5 h-5" />
                </button>
              )}
            </div>
            {likeCount > 0 && (
              <p className="text-white/40 text-[11px] mt-1 ml-12 tabular-nums">
                {likeCount} like{likeCount === 1 ? "" : "s"}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
