"use client";

import { Message } from "@/lib/types";
import { useState, useRef, useEffect } from "react";
import { MapPin, User, GitBranch, Bell, Bookmark, Languages, Timer, File, FileText, FileImage, FileVideo, FileAudio, FileArchive, Pin, Repeat, MoreVertical, Check, CheckCheck, Star, SmilePlus, ExternalLink } from "lucide-react";
import { useDeviceContext } from "@/context/DeviceContext";
import ArchiveFog from "./ArchiveFog";
import ContextAnchor from "./ContextAnchor";
import ReactionQueries from "./ReactionQueries";
import { featuresApi } from "@/lib/api";
import { launchApi } from "@/lib/api";
import SpoilerMessage from "./SpoilerMessage";
import VoiceMessageBubble from "./VoiceMessageBubble";
import ViewOnceMessage from "./ViewOnceMessage";

interface MessageBubbleProps {
  message: Message;
  isOwn: boolean;
  onReact: (messageId: string, emoji: string) => void;
  onImageClick?: (url: string) => void;
  onSenderTap?: (sender: { id: string; username: string; avatar: string | null }) => void;
  showSender?: boolean;
  onEdit?: (message: Message) => void;
  onDelete?: (messageId: string, mode: "everyone" | "me") => void;
  onForward?: (message: Message) => void;
  onStar?: (messageId: string) => void;
  onReply?: (message: Message) => void;
  onPin?: (messageId: string) => void;
  searchHighlight?: string | null;
  isPinned?: boolean;
  isStarred?: boolean;
  decryptedText?: string;
  isHighlighted?: boolean;
  temporalZone?: string;
  onBranch?: (messageId: string) => void;
  onNudge?: (senderId: string) => void;
  onSaved?: (messageId: string) => void;
  onTranslate?: (messageId: string) => void;
  onSelfDestruct?: (messageId: string) => void;
  isSaved?: boolean;
  isFirstInGroup?: boolean;
  isLastInGroup?: boolean;
}

export default function MessageBubble({
  message, isOwn, onReact, onImageClick, onSenderTap, showSender,
  onEdit, onDelete, onForward, onStar, onReply, onPin, searchHighlight, isPinned, isStarred, decryptedText, isHighlighted,
  temporalZone, onBranch, onNudge, onSaved, onTranslate, onSelfDestruct, isSaved,
  isFirstInGroup = true, isLastInGroup = true,
}: MessageBubbleProps) {
  const { isApple, isMobile } = useDeviceContext();
  const [showReactions, setShowReactions] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showActions, setShowActions] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const longPressTimer = useRef<NodeJS.Timeout | null>(null);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const [swipeOffset, setSwipeOffset] = useState(0);

  useEffect(() => {
    const handleInteraction = (e: Event) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowReactions(false);
        setShowMenu(false);
        setShowActions(false);
      }
    };
    document.addEventListener("mousedown", handleInteraction);
    document.addEventListener("touchstart", handleInteraction);
    return () => {
      document.removeEventListener("mousedown", handleInteraction);
      document.removeEventListener("touchstart", handleInteraction);
    };
  }, []);

  const reactions = message.reactions ? Object.values(JSON.parse(message.reactions)) : [];
  const reactionCounts = reactions.reduce<Record<string, number>>((acc, emoji) => {
    acc[emoji as string] = (acc[emoji as string] || 0) + 1;
    return acc;
  }, {});

  const time = new Date(message.createdAt).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

  const highlightText = (text: string) => {
    if (!searchHighlight || !text) return text;
    const regex = new RegExp(`(${searchHighlight.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi");
    return text.replace(regex, "§$1§").split("§").map((part, i) =>
      regex.test(part) ? <mark key={i} className="bg-yellow-500/40 text-white rounded px-0.5">{part}</mark> : part
    );
  };

  if (message.deletedForEveryone) {
    return (
      <div className={`flex ${isOwn ? "justify-end" : "justify-start"} mb-2`}>
        <div className="max-w-[75%]">
          {message.replyTo && (
            <button
              onClick={(e) => { e.stopPropagation(); }}
              className={`w-full text-left text-xs px-3 py-1 rounded-t-lg border-l-4 ${isOwn ? "bg-green-700/30 border-green-400" : "bg-gray-600/30 border-blue-400"} text-gray-400 italic cursor-pointer`}
            >
              {message.replyTo.sender?.username}: {message.replyTo.text?.slice(0, 50) || "Media"}
            </button>
          )}
          <div className={`${isOwn ? "bg-green-600/30 text-gray-400" : "bg-gray-700/50 text-gray-500"} ${isApple ? "rounded-3xl" : "rounded-2xl"} px-4 py-2 italic text-sm ${
            isOwn ? "rounded-br-md" : "rounded-bl-md"
          }`}>
            This message was deleted
          </div>
        </div>
      </div>
    );
  }

  const renderLinkPreview = () => {
    if (!message.linkPreview) return null;
    try {
      const preview = JSON.parse(message.linkPreview);
      return (
        <div className={`rounded-lg overflow-hidden mt-2 border ${isOwn ? "bg-green-700/30 border-green-500/30" : "bg-gray-600/30 border-gray-500/30"}`}>
          {preview.image && (
            <img src={preview.image} alt="" className="w-full h-28 object-cover" />
          )}
          <div className="px-3 py-2">
            {preview.siteName && <p className="text-[10px] text-gray-400 uppercase">{preview.siteName}</p>}
            {preview.title && <p className={`text-xs font-medium mt-0.5 ${isOwn ? "text-white" : "text-gray-200"}`}>{preview.title}</p>}
            {preview.description && <p className="text-[11px] text-gray-400 mt-0.5 line-clamp-2">{preview.description}</p>}
          </div>
        </div>
      );
    } catch {
      return null;
    }
  };

  const getUrlPreview = () => {
    const displayText = decryptedText || message.text || "";
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    const match = displayText.match(urlRegex);
    if (!match || message.linkPreview || message.type !== "text") return null;
    const url = match[0];
    let hostname = "";
    try { hostname = new URL(url).hostname; } catch { hostname = url; }
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}
        className={`block rounded-lg overflow-hidden mt-2 border transition-colors hover:opacity-90 ${isOwn ? "bg-green-700/30 border-green-500/30" : "bg-gray-600/30 border-gray-500/30"}`}>
        <div className="px-3 py-2">
          <p className="text-[10px] text-green-400 font-medium uppercase">{hostname}</p>
          <p className="text-xs text-gray-400 mt-0.5 truncate">{url}</p>
        </div>
      </a>
    );
  };

  const formatBytes = (bytes: number | null | undefined) => {
    if (bytes == null || isNaN(bytes)) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  };

  const fileIcon = (name: string | null | undefined) => {
    const ext = (name?.split(".").pop() || "").toLowerCase();
    const cls = "w-8 h-8 flex-shrink-0";
    if (["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"].includes(ext)) return <FileImage className={`${cls} text-emerald-400`} />;
    if (["mp4", "webm", "mov", "mkv", "avi"].includes(ext)) return <FileVideo className={`${cls} text-violet-400`} />;
    if (["mp3", "ogg", "wav", "m4a", "opus"].includes(ext)) return <FileAudio className={`${cls} text-amber-400`} />;
    if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return <FileArchive className={`${cls} text-orange-400`} />;
    if (["pdf", "doc", "docx", "txt", "md"].includes(ext)) return <FileText className={`${cls} text-blue-400`} />;
    return <File className={`${cls} text-gray-400`} />;
  };

  const renderContent = () => {
    switch (message.type) {
      case "location":
        try {
          const loc = JSON.parse(message.locationData || "{}");
          const mapsUrl = loc.lat != null && loc.lng != null
            ? `https://www.google.com/maps/search/?api=1&query=${loc.lat},${loc.lng}`
            : null;
          return (
            <div className="w-56 overflow-hidden rounded-xl border border-white/10 bg-white/[0.04]">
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
            <div className="w-56 overflow-hidden rounded-xl border border-white/10 bg-white/[0.04]">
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
          <div className="w-60 overflow-hidden rounded-xl border border-white/10">
            <div
              className="relative group max-h-64 overflow-hidden cursor-pointer bg-black/30"
              onClick={() => onImageClick?.(message.fileUrl!)}
              role="button"
              tabIndex={0}
              aria-label={`Open image ${message.fileName || ""}`}
              onKeyDown={(e) => { if (e.key === "Enter") onImageClick?.(message.fileUrl!); }}
            >
              <img
                src={message.fileUrl!}
                alt={message.fileName || "Image"}
                loading="lazy"
                className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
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
          <div className="w-60 overflow-hidden rounded-xl border border-white/10 bg-black/30">
            <video controls playsInline preload="metadata" className="w-full max-h-64 object-cover">
              <source src={message.fileUrl!} />
            </video>
            {(message.fileName || message.fileSize != null || message.duration != null) && (
              <div className="px-2.5 py-1.5 text-[11px] text-white/50 truncate">
                {message.fileName || "Video"}{message.fileSize != null && ` • ${formatBytes(message.fileSize)}`}
              </div>
            )}
          </div>
        );
      case "audio":
        return (
          <div className="rounded-xl overflow-hidden min-w-52">
            <VoiceMessageBubble
              fileUrl={message.fileUrl!}
              duration={(message as any).voiceDuration || message.duration}
              waveform={(message as any).voiceWaveform}
            />
          </div>
        );
      case "file":
        return (
          <a
            href={message.fileUrl!}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="flex items-center gap-3 p-3 w-56 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] transition-colors"
          >
            {fileIcon(message.fileName)}
            <div className="min-w-0 flex-1">
              <p className="text-sm text-white font-medium truncate">{message.fileName || "File"}</p>
              <p className="text-[11px] text-white/40">{formatBytes(message.fileSize) || "Document"}</p>
            </div>
            <ExternalLink className="w-4 h-4 text-white/30 flex-shrink-0" />
          </a>
        );
      default:
        const displayText = decryptedText || message.text || "";
        const content = searchHighlight ? highlightText(displayText) : renderFormattedText(displayText);
        return <p className="text-sm whitespace-pre-wrap">{message.spoiler ? <SpoilerMessage>{content}</SpoilerMessage> : content}</p>;
    }
  };

  const renderFormattedText = (text: string): React.ReactNode[] => {
    if (!text) return [];
    const patterns: { regex: RegExp; render: (content: string, i: number) => React.ReactNode }[] = [
      { regex: /`([^`]+)`/g, render: (c, i) => <code key={i} className="bg-gray-700 px-1 rounded text-xs font-mono">{c}</code> },
      { regex: /\*\*([^*]+)\*\*/g, render: (c, i) => <strong key={i} className="font-bold">{c}</strong> },
      { regex: /\*([^*]+)\*/g, render: (c, i) => <em key={i} className="italic">{c}</em> },
      { regex: /~~([^~]+)~~/g, render: (c, i) => <del key={i} className="line-through opacity-70">{c}</del> },
    ];
    const linkMention = /(https?:\/\/[^\s]+)|@(\w+)/g;

    let nodes: React.ReactNode[] = [text];
    for (const { regex, render } of patterns) {
      const next: React.ReactNode[] = [];
      for (const node of nodes) {
        if (typeof node !== "string") { next.push(node); continue; }
        const parts: React.ReactNode[] = [];
        let last = 0, m;
        regex.lastIndex = 0;
        while ((m = regex.exec(node as string)) !== null) {
          if (m.index > last) parts.push((node as string).slice(last, m.index));
          parts.push(render(m[1], parts.length));
          last = m.index + m[0].length;
        }
        if (last < (node as string).length) parts.push((node as string).slice(last));
        next.push(...parts);
      }
      nodes = next;
    }

    // Render links and mentions in the final strings
    const result: React.ReactNode[] = [];
    for (const node of nodes) {
      if (typeof node !== "string") { result.push(node); continue; }
      const parts: React.ReactNode[] = [];
      let last = 0, m;
      linkMention.lastIndex = 0;
      while ((m = linkMention.exec(node as string)) !== null) {
        if (m.index > last) parts.push((node as string).slice(last, m.index));
        if (m[1]) {
          parts.push(
            <a key={`l${m.index}`} href={m[1]} target="_blank" rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="text-blue-400 underline hover:text-blue-300">{m[1]}</a>
          );
        } else if (m[2]) {
          parts.push(
            <span key={`m${m.index}`} className="text-blue-400 font-medium bg-blue-500/10 px-0.5 rounded">@{m[2]}</span>
          );
        }
        last = m.index + m[0].length;
      }
      if (last < (node as string).length) parts.push((node as string).slice(last));
      result.push(...parts);
    }
    return result;
  };

  const renderReply = () => {
    if (!message.replyTo) return null;
    return (
      <button
        onClick={(e) => { e.stopPropagation(); }}
        className={`w-full text-left text-xs px-3 py-1.5 rounded-t-lg border-l-4 mb-1 cursor-pointer hover:brightness-110 transition-all flex items-start gap-2 ${isOwn ? "bg-green-700/30 border-green-400" : "bg-gray-600/30 border-blue-400"}`}
      >
        <GitBranch className="w-3 h-3 mt-0.5 flex-shrink-0 opacity-60" />
        <div className="overflow-hidden">
          <span className={`font-bold ${isOwn ? "text-green-400" : "text-blue-400"}`}>{message.replyTo.sender?.username}</span>
          <span className="text-gray-400 ml-1 truncate block">{message.replyTo.text?.slice(0, 80) || "Media"}</span>
        </div>
      </button>
    );
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
    touchStartY.current = e.touches[0]?.clientY ?? null;
    longPressTimer.current = setTimeout(() => setShowActions(true), 400);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const distance = e.touches[0].clientX - touchStartX.current;
    const verticalDistance = e.touches[0].clientY - touchStartY.current;
    if ((Math.abs(distance) > 8 || Math.abs(verticalDistance) > 8) && longPressTimer.current) clearTimeout(longPressTimer.current);
    if (Math.abs(verticalDistance) > Math.abs(distance)) return;
    setSwipeOffset(Math.max(0, Math.min(distance, 64)));
  };

  const handleTouchEnd = () => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    if (swipeOffset >= 44 && onReply) onReply(message);
    touchStartX.current = null;
    touchStartY.current = null;
    setSwipeOffset(0);
  };

  return (
    <div className={`flex ${isOwn ? "justify-end" : "justify-start"} ${isLastInGroup ? "mb-2" : "mb-0.5"} group ${isHighlighted ? "animate-pulse" : ""}`}
      style={{ ...(isHighlighted ? { backgroundColor: "rgba(34,197,94,0.15)", borderRadius: "8px", padding: "4px", margin: "2px 0" } : {}), transform: swipeOffset ? `translateX(${swipeOffset}px)` : undefined, transition: swipeOffset ? "none" : "transform 160ms ease" }}
      data-message-id={message.id}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onTouchMove={handleTouchMove}
    >
      <div className="relative max-w-[78%]">
        {isPinned && (
          <div className="text-[10px] text-yellow-400 flex items-center gap-1 mb-1 px-1">
            <Pin className="w-3 h-3" />
            Pinned
          </div>
        )}
        {isLastInGroup && <span aria-hidden className={`absolute bottom-0 z-0 h-3 w-3 ${isOwn ? "-right-1 bg-emerald-500 [clip-path:polygon(0_0,100%_100%,0_100%)]" : "-left-1 bg-white/[0.08] [clip-path:polygon(100%_0,0_100%,100%_100%)]"}`} />}
        <div
          role="button"
          tabIndex={0}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches) setShowActions((v) => !v); } }}
          onClick={() => { if (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches) setShowActions((v) => !v); }}
          className={`relative z-10 ${isOwn ? "bg-gradient-to-br from-emerald-400 via-emerald-500 to-emerald-600 text-white shadow-sm" : "bg-white/[0.06] border border-white/[0.08] text-gray-100 backdrop-blur-sm"} rounded-2xl overflow-hidden ${
           isOwn ? `${isFirstInGroup ? (isApple ? "rounded-tr-3xl" : "rounded-tr-2xl") : "rounded-tr-md"} ${isLastInGroup ? "rounded-br-md" : (isApple ? "rounded-br-3xl" : "rounded-br-2xl")}` : `${isFirstInGroup ? (isApple ? "rounded-tl-3xl" : "rounded-tl-2xl") : "rounded-tl-md"} ${isLastInGroup ? "rounded-bl-md" : (isApple ? "rounded-bl-3xl" : "rounded-bl-2xl")}`
        }`}>
          {renderReply()}
          <div className="px-4 py-2">
            {!isOwn && showSender && (
              <button
                onClick={(e) => { e.stopPropagation(); onSenderTap?.(message.sender); }}
                className="text-xs text-green-400 font-medium mb-1 hover:underline text-left block"
              >
                {message.sender.username}
              </button>
            )}
            <ArchiveFog
              messageAge={(Date.now() - new Date(message.createdAt).getTime()) / 3600000}
              zoneDuration={temporalZone === "permanent" ? Infinity : temporalZone === "1h" ? 1 : temporalZone === "3d" ? 72 : temporalZone === "7d" ? 168 : temporalZone === "24h" ? 24 : temporalZone === "30d" ? 720 : Infinity}
            >
              {message.forwardedFromId && (
                <p className="text-[10px] text-gray-300 italic mb-1 flex items-center gap-1">
                  <Repeat className="w-3 h-3" />
                  Forwarded from {message.forwardedFrom?.username || "unknown"}
                </p>
              )}
              {message.viewOnce ? (
                <ViewOnceMessage
                  messageId={message.id}
                  text={message.text}
                  type={message.type}
                  isOwn={isOwn}
                  viewedAt={message.viewedAt}
                >
                  {renderContent()}
                </ViewOnceMessage>
              ) : renderContent()}
            </ArchiveFog>
            {renderLinkPreview()}
            {getUrlPreview()}
            {message.anchorLat != null && message.anchorLng != null && (
              <div className="mt-1 px-2 py-1 bg-blue-900/30 rounded text-[10px] text-blue-400 flex items-center gap-1">
                <MapPin className="w-3 h-3" /> {message.anchorLabel || "Anchored location"} ({message.anchorRadius || 50}m)
              </div>
            )}
            <div className={`flex items-center gap-1 mt-1 ${isOwn ? "justify-end" : "justify-start"}`}>
              {isStarred && (
                <Star className="w-3 h-3 text-yellow-400" fill="currentColor" aria-label="Starred" />
              )}
              {message.edited && <span className="text-xs opacity-50 mr-1">(edited)</span>}
              <span className="text-xs opacity-60">{time}</span>
              {isOwn && (() => {
                const readByArr = JSON.parse(message.readBy || "[]");
                const othersRead = readByArr.length > 0;
                const isSending = (message as any)._sending;

                if (isSending) {
                  return (
                    <Check className="w-4 h-4 text-gray-400 animate-pulse" aria-label="Sending" />
                  );
                }

                if (othersRead) {
                  return (
                    <CheckCheck className="w-[18px] h-[18px] text-[#53bdeb]" />
                  );
                }

                return (
                  <CheckCheck className="w-[18px] h-[18px] text-gray-400" />
                );
              })()}
            </div>
          </div>
        </div>

        {Object.keys(reactionCounts).length > 0 && (
          <div className={`flex gap-1 mt-1 ${isOwn ? "justify-end" : "justify-start"}`}>
            {Object.entries(reactionCounts).map(([emoji, count]) => (
              <span key={emoji} className="text-xs bg-[#17171c]/95 rounded-full px-2 py-1 border border-white/10 shadow-lg backdrop-blur-xl">
                {emoji} {count > 1 ? count : ""}
              </span>
            ))}
          </div>
        )}

        {isOwn && <ContextAnchor messageId={message.id} isOwn={isOwn} />}

        <div className={`absolute top-1/2 -translate-y-1/2 ${isOwn ? "left-0 -translate-x-full -ml-2" : "right-0 translate-x-full ml-2"} flex flex-col gap-1 transition-all ${showActions ? "opacity-100 translate-x-0" : "opacity-0 pointer-events-none md:opacity-0 md:group-hover:opacity-100 md:group-hover:pointer-events-auto md:group-hover:translate-x-0"}`}>
          <button
            onClick={() => setShowReactions(!showReactions)}
            aria-label="React to message"
            className={`bg-[#1a1a1e]/90 rounded-full border border-white/10 hover:border-white/20 hover:bg-white/10 flex items-center justify-center shadow-md backdrop-blur-md active:scale-95 transition-all text-white/70 hover:text-white ${isMobile ? "w-8 h-8" : "w-6 h-6"}`}
            title="React"
          >
            <SmilePlus className={isMobile ? "w-4 h-4" : "w-3.5 h-3.5"} />
          </button>
          <button
            onClick={() => setShowMenu(!showMenu)}
            className={`bg-[#1a1a1e]/90 rounded-full border border-white/10 hover:border-white/20 hover:bg-white/10 flex items-center justify-center shadow-md backdrop-blur-md active:scale-95 transition-all text-white/70 hover:text-white ${isMobile ? "w-8 h-8" : "w-6 h-6"}`}
            title="More"
          >
            <MoreVertical className={`w-3 h-3`} />
          </button>
        </div>

        {showReactions && (
          <ReactionQueries
            messageId={message.id}
            onReaction={(msgId, emoji) => { onReact(msgId, emoji); setShowReactions(false); }}
            onClose={() => setShowReactions(false)}
          />
        )}

        {showMenu && (
          <div
            ref={menuRef}
            className={`absolute top-0 ${isOwn ? "right-full mr-2" : "left-full ml-2"} -translate-y-0 bg-[#17171c]/95 rounded-2xl shadow-2xl border border-white/10 backdrop-blur-xl z-20 py-1.5 min-w-[180px]`}
          >
            {onReply && <button onClick={() => { onReply(message); setShowMenu(false); }} className="w-full px-3 py-2 text-left text-sm text-gray-200 hover:bg-gray-700">Reply</button>}
            {onForward && <button onClick={() => { onForward(message); setShowMenu(false); }} className="w-full px-3 py-2 text-left text-sm text-gray-200 hover:bg-gray-700">Forward</button>}
            {onBranch && <button onClick={() => { onBranch(message.id); setShowMenu(false); }} className="w-full px-3 py-2 text-left text-sm text-gray-200 hover:bg-gray-700 flex items-center gap-2"><GitBranch className="w-4 h-4" /> Branch</button>}
            {onNudge && !isOwn && <button onClick={() => { onNudge(message.senderId); setShowMenu(false); }} className="w-full px-3 py-2 text-left text-sm text-orange-400 hover:bg-gray-700 flex items-center gap-2"><Bell className="w-4 h-4" /> Nudge</button>}
            {onSaved && <button onClick={() => { onSaved(message.id); setShowMenu(false); }} className="w-full px-3 py-2 text-left text-sm text-gray-200 hover:bg-gray-700 flex items-center gap-2"><Bookmark className="w-4 h-4" /> {isSaved ? "Unsave" : "Save"}</button>}
            {onTranslate && message.text && <button onClick={() => { onTranslate(message.id); setShowMenu(false); }} className="w-full px-3 py-2 text-left text-sm text-gray-200 hover:bg-gray-700 flex items-center gap-2"><Languages className="w-4 h-4" /> Translate</button>}
            {onStar && <button onClick={() => { onStar(message.id); setShowMenu(false); }} className="w-full px-3 py-2 text-left text-sm text-gray-200 hover:bg-gray-700">Star</button>}
            {onPin && <button onClick={() => { onPin(message.id); setShowMenu(false); }} className="w-full px-3 py-2 text-left text-sm text-gray-200 hover:bg-gray-700">Pin</button>}
            {onEdit && isOwn && message.type === "text" && <button onClick={() => { onEdit(message); setShowMenu(false); }} className="w-full px-3 py-2 text-left text-sm text-gray-200 hover:bg-gray-700">Edit</button>}
            {onSelfDestruct && isOwn && <button onClick={() => { onSelfDestruct(message.id); setShowMenu(false); }} className="w-full px-3 py-2 text-left text-sm text-gray-200 hover:bg-gray-700 flex items-center gap-2"><Timer className="w-4 h-4" /> Self-Destruct</button>}
            {isOwn && message.edited && message.editHistory && (
              <button onClick={() => { setShowMenu(false); alert(JSON.stringify(JSON.parse(message.editHistory!), null, 2)); }}
                className="w-full px-3 py-2 text-left text-sm text-gray-200 hover:bg-gray-700">Edit history</button>
            )}
            {onDelete && isOwn && (
              <>
                <div className="border-t border-gray-700 my-1" />
                <button onClick={() => { onDelete(message.id, "everyone"); setShowMenu(false); }} className="w-full px-3 py-2 text-left text-sm text-red-400 hover:bg-gray-700">Delete for Everyone</button>
              </>
            )}
            {onDelete && (
              <button onClick={() => { onDelete(message.id, "me"); setShowMenu(false); }} className="w-full px-3 py-2 text-left text-sm text-red-400 hover:bg-gray-700">Delete for Me</button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
