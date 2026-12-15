"use client";

import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import EnhancedVideoPlayer from "./EnhancedVideoPlayer";

interface MediaViewerProps {
  src: string;
  type: "image" | "video";
  alt?: string;
  onClose: () => void;
}

export default function MediaViewer({ src, type, alt = "Shared media", onClose }: MediaViewerProps) {
  const [savingImage, setSavingImage] = useState(false);
  const [saveError, setSaveError] = useState("");

  const saveImage = async () => {
    setSavingImage(true);
    setSaveError("");
    try {
      const response = await fetch(src);
      if (!response.ok) throw new Error("The image could not be downloaded.");
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = (alt || "Flopram-image").replace(/[^a-zA-Z0-9._-]/g, "_") + ".jpg";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
    } catch (error: any) {
      setSaveError(error?.message || "Could not save this image. Check your connection.");
    } finally {
      setSavingImage(false);
    }
  };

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
      {type === "image" && (
        <button
          type="button"
          onClick={() => void saveImage()}
          disabled={savingImage}
          aria-label="Save image to device"
          className="absolute right-16 top-3 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-40"
        >
          <Download className="h-5 w-5" />
        </button>
      )}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close media viewer"
        className="absolute right-3 top-3 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
      >
        <X className="h-5 w-5" />
      </button>
      {saveError && <p role="status" className="absolute bottom-4 left-4 right-4 z-10 rounded-xl bg-black/80 p-3 text-center text-xs text-rose-300">{saveError}</p>}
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
