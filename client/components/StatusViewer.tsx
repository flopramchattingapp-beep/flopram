"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { StatusGroup } from "@/lib/types";
import { statusApi } from "@/lib/api";

interface StatusViewerProps {
  group: StatusGroup;
  startIndex: number;
  onClose: () => void;
  onViewed: () => void;
  currentUserId?: string;
  onReplyToStatus?: (statusUserId: string, statusUsername: string, statusId: string) => void;
}

export default function StatusViewer({ group, startIndex, onClose, onViewed, currentUserId, onReplyToStatus }: StatusViewerProps) {
  const [currentIndex, setCurrentIndex] = useState(startIndex);
  const [progress, setProgress] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [viewers, setViewers] = useState<any[]>([]);
  const [showViewers, setShowViewers] = useState(false);
  const [loadingViewers, setLoadingViewers] = useState(false);
  const [replyText, setReplyText] = useState("");
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  const currentStatus = group.statuses[currentIndex];
  const isOwnStatus = currentUserId && currentStatus?.userId === currentUserId;
  const duration = 5000;

  const markViewed = useCallback(async (statusId: string) => {
    try {
      await statusApi.view(statusId);
    } catch {}
  }, []);

  const goNext = useCallback(() => {
    if (currentIndex < group.statuses.length - 1) {
      setCurrentIndex((i) => i + 1);
      setProgress(0);
      setShowViewers(false);
    } else {
      onViewed();
      onClose();
    }
  }, [currentIndex, group.statuses.length, onClose, onViewed]);

  const goPrev = useCallback(() => {
    if (currentIndex > 0) {
      setCurrentIndex((i) => i - 1);
      setProgress(0);
      setShowViewers(false);
    }
  }, [currentIndex]);

  const loadViewers = useCallback(async (statusId: string) => {
    if (!isOwnStatus) return;
    setLoadingViewers(true);
    try {
      const data = await statusApi.views(statusId);
      setViewers(data);
    } catch {}
    setLoadingViewers(false);
  }, [isOwnStatus]);

  const handleViewCountClick = useCallback(async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (showViewers) {
      setShowViewers(false);
      return;
    }
    if (currentStatus) {
      await loadViewers(currentStatus.id);
      setShowViewers(true);
    }
  }, [showViewers, currentStatus, loadViewers]);

  useEffect(() => {
    if (!currentStatus) return;
    markViewed(currentStatus.id);

    setProgress(0);
    if (intervalRef.current) clearInterval(intervalRef.current);
    if (timerRef.current) clearTimeout(timerRef.current);

    const startTime = Date.now();
    intervalRef.current = setInterval(() => {
      if (isPaused) return;
      const elapsed = Date.now() - startTime;
      setProgress(Math.min((elapsed / duration) * 100, 100));
    }, 50);

    timerRef.current = setTimeout(() => {
      goNext();
    }, duration);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [currentIndex, isPaused]);

  const formatTime = (dateStr: string) => {
    const d = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - d.getTime();
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
    return d.toLocaleDateString();
  };

  if (!currentStatus) return null;

  const viewCount = currentStatus._count?.views || 0;

  return (
    <div className="fixed inset-0 z-50 bg-black flex items-center justify-center" onClick={onClose}>
      <div
        className="relative w-full max-w-md h-[90vh] max-h-[700px] rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="w-full h-full flex items-center justify-center"
          style={{ backgroundColor: currentStatus.mediaUrl ? "#000" : currentStatus.backgroundColor }}
        >
          {currentStatus.mediaUrl ? (
            currentStatus.mediaType === "video" ? (
              <video src={currentStatus.mediaUrl} className="w-full h-full object-cover" autoPlay muted />
            ) : (
              <img src={currentStatus.mediaUrl} alt="" className="w-full h-full object-cover" />
            )
          ) : (
            <p className="text-white text-xl text-center px-8 font-medium">{currentStatus.text}</p>
          )}
        </div>

        <div className="absolute top-0 left-0 right-0 p-3 flex gap-1">
          {group.statuses.map((_, i) => (
            <div key={i} className="flex-1 h-0.5 bg-white/30 rounded-full overflow-hidden">
              <div
                className="h-full bg-white rounded-full transition-all"
                style={{
                  width: i < currentIndex ? "100%" : i === currentIndex ? `${progress}%` : "0%",
                }}
              />
            </div>
          ))}
        </div>

        <div className="absolute top-6 left-0 right-0 flex items-center px-4 gap-3">
          <div className="w-8 h-8 rounded-full bg-green-600 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
            {group.user.avatar ? (
              <img src={group.user.avatar} alt="" className="w-full h-full rounded-full object-cover" />
            ) : (
              group.user.username.charAt(0).toUpperCase()
            )}
          </div>
          <span className="text-white text-sm font-medium">{group.user.username}</span>
          <span className="text-white/60 text-xs">{formatTime(currentStatus.createdAt)}</span>
          <button onClick={onClose} className="ml-auto text-white">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div
          className="absolute inset-y-0 left-0 w-1/3 cursor-pointer"
          onClick={(e) => { e.stopPropagation(); goPrev(); }}
          onMouseDown={() => setIsPaused(true)}
          onMouseUp={() => setIsPaused(false)}
          onTouchStart={() => setIsPaused(true)}
          onTouchEnd={() => setIsPaused(false)}
        />
        <div
          className="absolute inset-y-0 right-0 w-1/3 cursor-pointer"
          onClick={(e) => { e.stopPropagation(); goNext(); }}
          onMouseDown={() => setIsPaused(true)}
          onMouseUp={() => setIsPaused(false)}
          onTouchStart={() => setIsPaused(true)}
          onTouchEnd={() => setIsPaused(false)}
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
                <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                </svg>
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
                <button onClick={(e) => { e.stopPropagation(); setShowViewers(false); }}
                  className="text-gray-400 hover:text-white">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              {viewers.length === 0 ? (
                <p className="text-gray-500 text-xs text-center py-4">No views yet</p>
              ) : (
                viewers.map((v: any) => (
                  <div key={v.id} className="flex items-center gap-3 px-3 py-2 hover:bg-gray-800/50 transition-colors">
                    <div className="w-8 h-8 rounded-full bg-green-600 flex items-center justify-center text-white text-xs font-bold flex-shrink-0 overflow-hidden">
                      {v.user.avatar ? (
                        <img src={v.user.avatar} alt="" className="w-full h-full object-cover" />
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
              <input
                type="text"
                value={replyText}
                onChange={(e) => { setReplyText(e.target.value); setIsPaused(true); }}
                onFocus={() => setIsPaused(true)}
                placeholder={`Reply to ${group.user.username}'s status...`}
                className="flex-1 px-3 py-2 bg-white/10 text-white rounded-full text-sm placeholder:text-white/40 focus:outline-none focus:bg-white/20"
              />
              {replyText.trim() && (
                <button
                  onClick={() => {
                    onReplyToStatus?.(group.userId, group.user.username, currentStatus.id);
                    setReplyText("");
                    onClose();
                  }}
                  className="p-2 bg-green-600 text-white rounded-full hover:bg-green-500 transition-colors"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                  </svg>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
