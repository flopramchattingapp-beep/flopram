"use client";

import { useState, useRef, useEffect, useCallback } from "react";

interface VoiceMessageBubbleProps {
  fileUrl: string;
  duration?: number | null;
  waveform?: string | null;
}

export default function VoiceMessageBubble({ fileUrl, duration, waveform }: VoiceMessageBubbleProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(duration || 0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationRef = useRef<number | null>(null);

  useEffect(() => {
    if (!audioRef.current) {
      audioRef.current = new Audio(fileUrl);
      audioRef.current.preload = "metadata";
      audioRef.current.onloadedmetadata = () => {
        if (audioRef.current && !audioDuration) {
          setAudioDuration(audioRef.current.duration);
        }
      };
      audioRef.current.onended = () => {
        setIsPlaying(false);
        setCurrentTime(0);
        if (animationRef.current) cancelAnimationFrame(animationRef.current);
      };
      audioRef.current.ontimeupdate = () => {
        if (audioRef.current) setCurrentTime(audioRef.current.currentTime);
      };
    }
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [fileUrl, audioDuration]);

  useEffect(() => {
    if (waveform && canvasRef.current) {
      drawWaveform(waveform);
    }
  }, [waveform]);

  const drawWaveform = useCallback((wf: string) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);
    const w = rect.width;
    const h = rect.height;

    let samples: number[];
    try {
      samples = JSON.parse(atob(wf));
    } catch {
      samples = Array.from({ length: 50 }, () => Math.random());
    }

    const barWidth = w / samples.length;
    ctx.fillStyle = "#a0aec0";
    for (let i = 0; i < samples.length; i++) {
      const barHeight = Math.max(2, samples[i] * h * 0.8);
      const x = i * barWidth;
      const y = (h - barHeight) / 2;
      ctx.fillRect(x + 1, y, Math.max(1, barWidth - 2), barHeight);
    }
  }, []);

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    } else {
      audioRef.current.play();
      const animate = () => {
        if (audioRef.current) setCurrentTime(audioRef.current.currentTime);
        animationRef.current = requestAnimationFrame(animate);
      };
      animationRef.current = requestAnimationFrame(animate);
    }
    setIsPlaying(!isPlaying);
  };

  const totalSeconds = audioDuration || duration || 0;
  const elapsed = Math.min(currentTime, totalSeconds);
  const remaining = Math.max(0, totalSeconds - elapsed);
  const progress = totalSeconds > 0 ? (elapsed / totalSeconds) * 100 : 0;

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, "0")}`;
  };

  return (
    <div className="flex items-center gap-3 min-w-56 px-2 py-1" onClick={(e) => e.stopPropagation()}>
      <button
        onClick={togglePlay}
        className="w-10 h-10 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center flex-shrink-0 transition-colors"
        aria-label={isPlaying ? "Pause" : "Play"}
      >
        {isPlaying ? (
          <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 24 24">
            <path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" />
          </svg>
        ) : (
          <svg className="w-5 h-5 text-white ml-0.5" fill="currentColor" viewBox="0 0 24 24">
            <path d="M8 5v14l11-7z" />
          </svg>
        )}
      </button>

      <div className="flex-1 min-w-0">
        {waveform ? (
          <canvas ref={canvasRef} className="w-full h-10 rounded" />
        ) : (
          <div className="relative h-10 flex items-center">
            <div className="w-full h-1 bg-white/20 rounded-full">
              <div
                className="h-full bg-white rounded-full transition-all duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      <span className="text-xs text-white/70 font-mono flex-shrink-0 w-10 text-right">
        {isPlaying ? formatTime(remaining) : formatTime(totalSeconds)}
      </span>
    </div>
  );
}