"use client";

import { useMemo, useRef, useState } from "react";

interface VoiceMessageBubbleProps {
  fileUrl: string;
  duration?: number | null;
  waveform?: string | null;
}

function getWaveform(waveform?: string | null): number[] {
  if (waveform && typeof window !== "undefined") {
    try {
      const parsed = JSON.parse(window.atob(waveform));
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed
          .slice(0, 80)
          .map((sample) => (Number.isFinite(Number(sample)) ? Math.max(0.08, Math.min(1, Number(sample))) : 0.3));
      }
    } catch {
      // Older messages may contain an invalid waveform; use a stable visual fallback.
    }
  }
  return Array.from({ length: 42 }, (_, index) => {
    const shape = Math.abs(Math.sin(index * 0.67) * Math.cos(index * 0.19));
    return 0.18 + shape * 0.72;
  });
}

export default function VoiceMessageBubble({ fileUrl, duration, waveform }: VoiceMessageBubbleProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(duration || 0);
  const [playbackError, setPlaybackError] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const bars = useMemo(() => getWaveform(waveform), [waveform]);

  const totalSeconds = audioDuration || duration || 0;
  const progress = totalSeconds > 0 ? Math.min(100, (currentTime / totalSeconds) * 100) : 0;

  const formatTime = (seconds: number) => {
    const minutes = Math.floor(seconds / 60);
    const remainder = Math.floor(seconds % 60);
    return `${minutes}:${remainder.toString().padStart(2, "0")}`;
  };

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !fileUrl) return;
    setPlaybackError(false);
    if (audio.paused) {
      void audio.play().catch(() => {
        setIsPlaying(false);
        setPlaybackError(true);
      });
    } else {
      audio.pause();
    }
  };

  return (
    <div className="min-w-0 px-2 py-1" onClick={(event) => event.stopPropagation()}>
      <audio
        ref={audioRef}
        src={fileUrl}
        preload="metadata"
        onLoadedMetadata={(event) => {
          if (Number.isFinite(event.currentTarget.duration)) setAudioDuration(event.currentTarget.duration);
        }}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
        onError={() => {
          setIsPlaying(false);
          setPlaybackError(true);
        }}
      />
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={togglePlay}
          disabled={!fileUrl}
          className="w-10 h-10 rounded-full bg-white/20 hover:bg-white/30 disabled:opacity-40 flex items-center justify-center flex-shrink-0 transition-colors"
          aria-label={isPlaying ? "Pause voice message" : "Play voice message"}
        >
          {isPlaying ? (
            <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 24 24" aria-hidden>
              <path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" />
            </svg>
          ) : (
            <svg className="w-5 h-5 text-white ml-0.5" fill="currentColor" viewBox="0 0 24 24" aria-hidden>
              <path d="M8 5v14l11-7z" />
            </svg>
          )}
        </button>

        <div
          className="flex h-10 min-w-0 flex-1 items-center gap-[2px]"
          role="img"
          aria-label="Voice message waveform"
        >
          {bars.map((height, index) => (
            <span
              key={index}
              className={`min-w-[2px] flex-1 rounded-full transition-colors ${((index + 1) / bars.length) * 100 <= progress ? "bg-cyan-200" : "bg-white/45"}`}
              style={{ height: `${Math.max(14, height * 100)}%` }}
            />
          ))}
        </div>

        <span className="w-10 flex-shrink-0 text-right font-mono text-xs text-white/70">
          {isPlaying ? formatTime(currentTime) : formatTime(totalSeconds)}
        </span>
      </div>
      {playbackError && (
        <p role="status" className="mt-1 text-[10px] text-rose-200">
          Audio could not be played. Please try again.
        </p>
      )}
    </div>
  );
}
