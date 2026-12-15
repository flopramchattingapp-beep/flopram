"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import EnhancedVideoPlayer from "./EnhancedVideoPlayer";

interface MediaViewerProps {
  src: string;
  type: "image" | "video";
  alt?: string;
  onClose: () => void;
}

export default function MediaViewer({ src, type, alt = "Shared media", onClose }: MediaViewerProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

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
        <div className="w-full max-w-5xl" onClick={(event) => event.stopPropagation()}>
          <EnhancedVideoPlayer src={src} alt={alt} autoPlay downloadName="Flopram-video" />
        </div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          className="max-h-full max-w-full object-contain"
          onClick={(event) => event.stopPropagation()}
        />
      )}
    </div>
  );
}
