"use client";

import { useEffect, useRef, useState } from "react";
import { X, SkipBack, SkipForward, Maximize2, Download } from "lucide-react";

interface MediaViewerProps {
  src: string;
  type: "image" | "video";
  alt?: string;
  onClose: () => void;
}

const PLAYBACK_RATES = [1, 1.25, 1.5, 2, 0.5];

export default function MediaViewer({ src, type, alt = "Shared media", onClose }: MediaViewerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [rateIndex, setRateIndex] = useState(0);
  const playbackRate = PLAYBACK_RATES[rateIndex];

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (type === "video" && videoRef.current) {
        if (event.key === "ArrowLeft") videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 10);
        if (event.key === "ArrowRight") videoRef.current.currentTime = Math.min(videoRef.current.duration || Infinity, videoRef.current.currentTime + 10);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, type]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = playbackRate;
  }, [playbackRate]);

  const skip = (seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = Math.max(0, Math.min(video.duration || Infinity, video.currentTime + seconds));
  };

  const enterFullscreen = async () => {
    const video = videoRef.current;
    if (!video) return;
    try {
      if (video.requestFullscreen) await video.requestFullscreen();
      else if ((video as HTMLVideoElement & { webkitEnterFullscreen?: () => void }).webkitEnterFullscreen) {
        (video as HTMLVideoElement & { webkitEnterFullscreen: () => void }).webkitEnterFullscreen();
      }
    } catch { /* The browser may disallow fullscreen in an embedded context. */ }
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/95 p-3 sm:p-8"
      role="dialog"
      aria-modal="true"
      aria-label="Media viewer"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close media viewer"
        className="absolute right-3 top-3 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
      >
        <X className="h-5 w-5" />
      </button>
      {type === "video" ? (
        <div className="flex max-h-full max-w-full flex-col items-center gap-3" onClick={(event) => event.stopPropagation()}>
          <video
            ref={videoRef}
            src={src}
            aria-label={alt}
            controls
            autoPlay
            playsInline
            className="max-h-[78vh] max-w-full rounded-lg"
          />
          <div className="flex flex-wrap items-center justify-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-2 text-white">
            <button type="button" onClick={() => skip(-10)} aria-label="Back 10 seconds" className="flex items-center gap-1 rounded-full px-3 py-2 hover:bg-white/10">
              <SkipBack className="h-4 w-4" /> <span className="text-xs">10s</span>
            </button>
            <button
              type="button"
              onClick={() => setRateIndex((index) => (index + 1) % PLAYBACK_RATES.length)}
              aria-label="Change playback speed"
              className="min-w-14 rounded-full px-3 py-2 text-sm font-semibold hover:bg-white/10"
            >
              {playbackRate}×
            </button>
            <button type="button" onClick={() => skip(10)} aria-label="Forward 10 seconds" className="flex items-center gap-1 rounded-full px-3 py-2 hover:bg-white/10">
              <SkipForward className="h-4 w-4" /> <span className="text-xs">10s</span>
            </button>
            <button type="button" onClick={enterFullscreen} aria-label="Full screen" className="rounded-full p-2 hover:bg-white/10">
              <Maximize2 className="h-4 w-4" />
            </button>
            <a href={src} download className="rounded-full p-2 hover:bg-white/10" aria-label="Save video">
              <Download className="h-4 w-4" />
            </a>
          </div>
        </div>
      ) : (
        <div className="flex max-h-full max-w-full flex-col items-center gap-3" onClick={(event) => event.stopPropagation()}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt}
            className="max-h-[85vh] max-w-full object-contain"
          />
          <a href={src} download className="flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-sm text-white hover:bg-white/20">
            <Download className="h-4 w-4" /> Save image
          </a>
        </div>
      )}
    </div>
  );
}
