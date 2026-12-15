"use client";

import { useRef, useState } from "react";
import { Download, Maximize2, PictureInPicture2, Rewind, FastForward, Volume2, VolumeX } from "lucide-react";

interface EnhancedVideoPlayerProps {
  src: string;
  alt?: string;
  autoPlay?: boolean;
  compact?: boolean;
  downloadName?: string;
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

function clock(value: number) {
  if (!Number.isFinite(value) || value < 0) return "0:00";
  const seconds = Math.floor(value);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** HTML5 player with consistent skip, speed, fullscreen, PiP and save actions. */
export default function EnhancedVideoPlayer({
  src,
  alt = "Shared video",
  autoPlay = false,
  compact = false,
  downloadName = "Flopram-video",
}: EnhancedVideoPlayerProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [speedIndex, setSpeedIndex] = useState(2);
  const [muted, setMuted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const seek = (delta: number) => {
    const video = videoRef.current;
    if (video) video.currentTime = Math.max(0, Math.min(duration || video.duration || 0, video.currentTime + delta));
  };

  const changeSpeed = () => {
    const next = (speedIndex + 1) % SPEEDS.length;
    setSpeedIndex(next);
    if (videoRef.current) videoRef.current.playbackRate = SPEEDS[next];
  };

  const toggleFullscreen = async () => {
    const root = rootRef.current;
    const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    } else if (root?.requestFullscreen) {
      await root.requestFullscreen().catch(() => video?.webkitEnterFullscreen?.());
    } else {
      video?.webkitEnterFullscreen?.();
    }
  };

  const saveVideo = async () => {
    setSaving(true);
    setSaveError("");
    try {
      const response = await fetch(src);
      if (!response.ok) throw new Error("The video could not be downloaded.");
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = downloadName.replace(/[^a-zA-Z0-9._-]/g, "_");
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
    } catch (error: any) {
      setSaveError(error?.message || "Could not save this video. Check your connection.");
    } finally {
      setSaving(false);
    }
  };

  const togglePictureInPicture = async () => {
    const video = videoRef.current;
    if (!video || !("requestPictureInPicture" in video)) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch {}
  };

  return (
    <div ref={rootRef} className={`w-full min-w-0 overflow-hidden rounded-xl bg-black ${compact ? "max-w-60" : "max-w-full"}`}>
      <video
        ref={videoRef}
        src={src}
        aria-label={alt}
        controls
        autoPlay={autoPlay}
        playsInline
        preload="auto"
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || 0)}
        onDurationChange={(event) => setDuration(event.currentTarget.duration || 0)}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onVolumeChange={(event) => setMuted(event.currentTarget.muted)}
        className={`block w-full max-w-full object-contain ${compact ? "max-h-64" : "max-h-[78vh]"}`}
      />
      <div className="flex items-center gap-1.5 border-t border-white/10 bg-[#080b12] px-2 py-2 text-white">
        <button type="button" onClick={() => seek(-10)} aria-label="Skip backward 10 seconds" className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/10">
          <Rewind className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => seek(10)} aria-label="Skip forward 10 seconds" className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/10">
          <FastForward className="h-4 w-4" />
        </button>
        <span className="min-w-[72px] text-[10px] tabular-nums text-white/65">{clock(currentTime)} / {clock(duration)}</span>
        <input
          aria-label="Seek video"
          type="range"
          min={0}
          max={Math.max(duration, 0.1)}
          step={0.1}
          value={Math.min(currentTime, duration || currentTime)}
          onChange={(event) => {
            const next = Number(event.target.value);
            if (videoRef.current) videoRef.current.currentTime = next;
            setCurrentTime(next);
          }}
          className="min-w-0 flex-1 accent-blue-500"
        />
        <button type="button" onClick={changeSpeed} aria-label={`Playback speed ${SPEEDS[speedIndex]} times`} className="min-w-10 rounded-lg px-1.5 py-1 text-[11px] font-semibold hover:bg-white/10">
          {SPEEDS[speedIndex]}×
        </button>
        <button type="button" onClick={() => {
          const video = videoRef.current;
          if (!video) return;
          video.muted = !video.muted;
          setMuted(video.muted);
        }} aria-label={muted ? "Unmute video" : "Mute video"} className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/10">
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
        <button type="button" onClick={togglePictureInPicture} aria-label="Picture in picture" className="hidden sm:flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/10">
          <PictureInPicture2 className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => void toggleFullscreen()} aria-label="Full screen video" className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/10">
          <Maximize2 className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => void saveVideo()} disabled={saving} aria-label="Save video to device" className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/10 disabled:opacity-40">
          <Download className="h-4 w-4" />
        </button>
      </div>
      {saveError && <p role="status" className="bg-[#080b12] px-3 pb-2 text-[11px] text-rose-300">{saveError}</p>}
    </div>
  );
}
