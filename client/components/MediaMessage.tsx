"use client";

import { Message } from "@/lib/types";
import { resolveMediaUrl } from "@/lib/media";
import {
  MapPin, User, File, FileText, FileImage, FileVideo, FileAudio, FileArchive, ExternalLink, Maximize2,
} from "lucide-react";
import VoiceMessageBubble from "./VoiceMessageBubble";
import SafeImage from "./ui/SafeImage";
import EnhancedVideoPlayer from "./EnhancedVideoPlayer";

interface MediaMessageProps {
  message: Message;
  onImageClick?: (url: string) => void;
  onVideoClick?: (url: string) => void;
}

export function formatBytes(bytes: number | null | undefined) {
  if (bytes == null || isNaN(bytes)) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function fileIcon(name: string | null | undefined) {
  const ext = (name?.split(".").pop() || "").toLowerCase();
  const cls = "w-8 h-8 flex-shrink-0";
  if (["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"].includes(ext)) return <FileImage className={`${cls} text-emerald-400`} />;
  if (["mp4", "webm", "mov", "mkv", "avi"].includes(ext)) return <FileVideo className={`${cls} text-violet-400`} />;
  if (["mp3", "ogg", "wav", "m4a", "opus"].includes(ext)) return <FileAudio className={`${cls} text-amber-400`} />;
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return <FileArchive className={`${cls} text-orange-400`} />;
  if (["pdf", "doc", "docx", "txt", "md"].includes(ext)) return <FileText className={`${cls} text-blue-400`} />;
  return <File className={`${cls} text-gray-400`} />;
}

/**
 * Reusable renderer for image, video, audio, file, location and
 * contact messages: rich cards with previews, sizes and actions.
 */
export default function MediaMessage({ message, onImageClick, onVideoClick }: MediaMessageProps) {
  switch (message.type) {
    case "location":
      try {
        const loc = JSON.parse(message.locationData || "{}");
        const mapsUrl = loc.lat != null && loc.lng != null
          ? `https://www.google.com/maps/search/?api=1&query=${loc.lat},${loc.lng}`
          : null;
        return (
          <div className="w-full max-w-56 overflow-hidden rounded-xl border border-white/10 bg-white/[0.04]">
            <div className="flex items-center gap-2.5 p-3">
              <span className="w-10 h-10 rounded-full bg-blue-500/15 border border-blue-500/20 flex items-center justify-center flex-shrink-0">
                <MapPin className="w-5 h-5 text-blue-400" />
              </span>
              <div className="min-w-0">
                <p className="text-sm text-white font-medium truncate">{loc.label || "Shared Location"}</p>
                {loc.lat != null && loc.lng != null && (
                  <p className="text-[11px] text-white/40 tabular-nums">{Number(loc.lat).toFixed(4)}, {Number(loc.lng).toFixed(4)}</p>
                )}
              </div>
            </div>
            {mapsUrl && (
              <a href={mapsUrl} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}
                className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-400 bg-blue-500/10 hover:bg-blue-500/15 border-t border-white/10 transition-colors">
                Open in Maps <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        );
      } catch { return <p className="text-sm flex items-center gap-1"><MapPin className="w-4 h-4" /> Location</p>; }
    case "contact":
      try {
        const c = JSON.parse(message.contactData || "{}");
        return (
          <div className="w-full max-w-56 overflow-hidden rounded-xl border border-white/10 bg-white/[0.04]">
            <div className="flex items-center gap-2.5 p-3">
              <div className="w-10 h-10 rounded-full bg-blue-600 flex items-center justify-center text-sm font-bold text-white flex-shrink-0 overflow-hidden">
                {c.name?.charAt(0)?.toUpperCase() || <User className="w-5 h-5" />}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-white truncate">{c.name || "Contact"}</p>
                {c.phone && <p className="text-[11px] text-white/40 tabular-nums">{c.phone}</p>}
              </div>
            </div>
            {c.phone && (
              <a href={`tel:${c.phone}`} onClick={(e) => e.stopPropagation()}
                className="block px-3 py-2 text-xs font-medium text-center text-blue-400 bg-blue-500/10 hover:bg-blue-500/15 border-t border-white/10 transition-colors">
                Call {c.phone}
              </a>
            )}
          </div>
        );
      } catch { return <p className="text-sm flex items-center gap-1"><User className="w-4 h-4" /> Contact</p>; }
    case "image":
      return (
        <div className="w-full max-w-60 overflow-hidden rounded-xl border border-white/10">
          <div
            className="relative group max-h-64 overflow-hidden cursor-pointer bg-black/30"
            onClick={() => onImageClick?.(resolveMediaUrl(message.fileUrl))}
            role="button"
            tabIndex={0}
            aria-label={`Open image ${message.fileName || ""}`}
            onKeyDown={(e) => { if (e.key === "Enter") onImageClick?.(resolveMediaUrl(message.fileUrl)); }}
          >
            <SafeImage
              src={resolveMediaUrl(message.fileUrl)}
              alt={message.fileName || "Image"}
              className="w-full min-h-24 bg-black/30"
              imgClassName="w-full h-full max-w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/30 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
          {(message.fileName || message.fileSize != null) && (
            <div className="px-2.5 py-1.5 text-[11px] text-white/50 truncate bg-black/30">
              {message.fileName || "Image"}{message.fileSize != null && ` • ${formatBytes(message.fileSize)}`}
            </div>
          )}
        </div>
      );
    case "video":
      return (
        <div className="relative w-full max-w-60 overflow-hidden rounded-xl border border-white/10 bg-black/30">
          {/* preload="auto": Android WebView does not paint a first frame for
              preload="metadata", so video bubbles looked like black boxes
              until the user pressed play. */}
          <EnhancedVideoPlayer
            src={resolveMediaUrl(message.fileUrl)}
            alt={message.fileName || "Shared video"}
            compact
            downloadName={message.fileName || "Flopram-video"}
          />
          {onVideoClick && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onVideoClick(resolveMediaUrl(message.fileUrl));
              }}
              aria-label={`View video ${message.fileName || ""} in full screen`}
              className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
          )}
          {(message.fileName || message.fileSize != null || message.duration != null) && (
            <div className="px-2.5 py-1.5 text-[11px] text-white/50 truncate">
              {message.fileName || "Video"}{message.fileSize != null && ` • ${formatBytes(message.fileSize)}`}
            </div>
          )}
        </div>
      );
    case "audio":
      return (
        <div className="rounded-xl overflow-hidden w-full max-w-52 min-w-0">
          <VoiceMessageBubble
            fileUrl={resolveMediaUrl(message.fileUrl)}
            duration={(message as any).voiceDuration || message.duration}
            waveform={(message as any).voiceWaveform}
          />
        </div>
      );
    case "file": {
      const fileUrl = resolveMediaUrl(message.fileUrl);
      const ext = (message.fileName?.split(".").pop() || "").toLowerCase();
      const imageExts = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "heic", "heif"];
      const videoExts = ["mp4", "webm", "mov", "mkv", "avi", "3gp", "3g2", "m4v"];
      // Media arriving as type "file" (older rows / some share intents) must
      // open in the in-app viewer too — a target="_blank" anchor hands the
      // raw Cloudinary URL to the Android system browser.
      const openInApp = imageExts.includes(ext)
        ? onImageClick
        : videoExts.includes(ext)
          ? onVideoClick
          : undefined;
      return (
        <a
          href={fileUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            e.stopPropagation();
            if (openInApp) {
              e.preventDefault();
              openInApp(fileUrl);
            }
          }}
          className="flex items-center gap-3 p-3 w-full max-w-56 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] transition-colors"
        >
          {fileIcon(message.fileName)}
          <div className="min-w-0 flex-1">
            <p className="text-sm text-white font-medium truncate">{message.fileName || "File"}</p>
            <p className="text-[11px] text-white/40">{formatBytes(message.fileSize) || "Document"}</p>
          </div>
          <ExternalLink className="w-4 h-4 text-white/30 flex-shrink-0" />
        </a>
      );
    }
    default:
      return null;
  }
}
