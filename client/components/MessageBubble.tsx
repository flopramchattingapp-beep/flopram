"use client";

import { Message } from "@/lib/types";
import { useState, useRef, useEffect } from "react";
import { MapPin, GitBranch, Bell, Bookmark, Languages, Timer, Pin, Pencil, Repeat, Reply, Forward, MoreVertical, Check, CheckCheck, Star, SmilePlus, AlertCircle, Trash2 } from "lucide-react";
import { useDeviceContext } from "@/context/DeviceContext";
import ArchiveFog from "./ArchiveFog";
import ContextAnchor from "./ContextAnchor";
import ReactionQueries from "./ReactionQueries";
import { featuresApi } from "@/lib/api";
import { launchApi } from "@/lib/api";
import SpoilerMessage from "./SpoilerMessage";
import VerifiedBadge from "./VerifiedBadge";
import ViewOnceMessage from "./ViewOnceMessage";
import MediaMessage from "./MediaMessage";
import DisappearingMessage from "./DisappearingMessage";
import TranslationView from "./TranslationView";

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
  translatedText?: string | null;
  onClearTranslation?: (messageId: string) => void;
  onRetry?: (message: Message) => void;
}

export default function MessageBubble({
  message, isOwn, onReact, onImageClick, onSenderTap, showSender,
  onEdit, onDelete, onForward, onStar, onReply, onPin, searchHighlight, isPinned, isStarred, decryptedText, isHighlighted,
  temporalZone, onBranch, onNudge, onSaved, onTranslate, onSelfDestruct, isSaved,
  isFirstInGroup = true, isLastInGroup = true, translatedText, onClearTranslation, onRetry,
}: MessageBubbleProps) {
  const { isApple, isMobile } = useDeviceContext();
  const [showReactions, setShowReactions] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showActions, setShowActions] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const longPressTimer = useRef<NodeJS.Timeout | null>(null);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const [swipeOffset, setSwipeOffset] = useState(0);

  useEffect(() => {
    const handleInteraction = (e: Event) => {
      const t = e.target as Node;
      if (menuRef.current && !menuRef.current.contains(t)) {
        setShowReactions(false);
        setShowMenu(false);
      }
      // Taps on the inline action bar must not dismiss it before click fires.
      if (
        (!menuRef.current || !menuRef.current.contains(t)) &&
        (!barRef.current || !barRef.current.contains(t))
      ) {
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

  const renderContent = () => {
    switch (message.type) {
      case "location":
      case "contact":
      case "image":
      case "video":
      case "audio":
      case "file":
        return <MediaMessage message={message} onImageClick={onImageClick} />;
      default:
        const displayText = decryptedText || message.text || "";
        const content = searchHighlight ? highlightText(displayText) : renderFormattedText(displayText);
        return (
          <>
            <p className="text-sm whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{message.spoiler ? <SpoilerMessage>{content}</SpoilerMessage> : content}</p>
            {translatedText && (
              <TranslationView text={translatedText} onClose={() => onClearTranslation?.(message.id)} />
            )}
          </>
        );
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

  // All secondary actions in one list so desktop (popup) and mobile
  // (bottom sheet) render the same options without duplicating logic.
  const menuItems: {
    key: string; label: string; danger?: boolean; icon?: React.ReactNode; show: boolean; onTap: () => void;
  }[] = [
    ...(onReply ? [{ key: "reply", label: "Reply", icon: <Reply className="w-4 h-4" />, show: true, onTap: () => onReply(message) }] : []),
    ...(onForward ? [{ key: "forward", label: "Forward", icon: <Forward className="w-4 h-4" />, show: true, onTap: () => onForward(message) }] : []),
    ...(onBranch ? [{ key: "branch", label: "Branch", icon: <GitBranch className="w-4 h-4" />, show: true, onTap: () => onBranch(message.id) }] : []),
    ...(onNudge && !isOwn ? [{ key: "nudge", label: "Nudge", icon: <Bell className="w-4 h-4" />, show: true, onTap: () => onNudge(message.senderId) }] : []),
    ...(onSaved ? [{ key: "save", label: isSaved ? "Unsave" : "Save", icon: <Bookmark className="w-4 h-4" />, show: true, onTap: () => onSaved(message.id) }] : []),
    ...(onTranslate && message.text ? [{ key: "translate", label: "Translate", icon: <Languages className="w-4 h-4" />, show: true, onTap: () => onTranslate(message.id) }] : []),
    ...(onStar ? [{ key: "star", label: "Star", icon: <Star className="w-4 h-4" />, show: true, onTap: () => onStar(message.id) }] : []),
    ...(onPin ? [{ key: "pin", label: "Pin", icon: <Pin className="w-4 h-4" />, show: true, onTap: () => onPin(message.id) }] : []),
    ...(onEdit && isOwn && message.type === "text" ? [{ key: "edit", label: "Edit", icon: <Pencil className="w-4 h-4" />, show: true, onTap: () => onEdit(message) }] : []),
    ...(onSelfDestruct && isOwn ? [{ key: "destruct", label: "Self-Destruct", icon: <Timer className="w-4 h-4" />, show: true, onTap: () => onSelfDestruct(message.id) }] : []),
    ...(isOwn && message.edited && message.editHistory ? [{ key: "history", label: "Edit history", show: true, onTap: () => alert(JSON.stringify(JSON.parse(message.editHistory!), null, 2)) }] : []),
    ...(onDelete && isOwn ? [{ key: "del-all", label: "Delete for Everyone", danger: true, icon: <Trash2 className="w-4 h-4" />, show: true, onTap: () => onDelete(message.id, "everyone") }] : []),
    ...(onDelete ? [{ key: "del-me", label: "Delete for Me", danger: true, icon: <Trash2 className="w-4 h-4" />, show: true, onTap: () => onDelete(message.id, "me") }] : []),
  ];

  return (
    <div className={`relative flex ${isOwn ? "justify-end" : "justify-start"} ${isLastInGroup ? "mb-2" : "mb-0.5"} group ${isHighlighted ? "animate-pulse" : ""}`}
      style={{ ...(isHighlighted ? { backgroundColor: "rgba(34,197,94,0.15)", borderRadius: "8px", padding: "4px", margin: "2px 0" } : {}), transform: swipeOffset ? `translateX(${swipeOffset}px)` : undefined, transition: swipeOffset ? "none" : "transform 160ms ease" }}
      data-message-id={message.id}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onTouchMove={handleTouchMove}
    >
      {/* Swipe-to-reply progress cue (WhatsApp-style) */}
      {swipeOffset > 8 && onReply && (
        <span
          className="absolute left-1 top-1/2 z-10 w-8 h-8 rounded-full bg-emerald-500/90 flex items-center justify-center shadow-lg pointer-events-none"
          style={{
            transform: `translateY(-50%) scale(${Math.min(1, 0.5 + swipeOffset / 88)})`,
            opacity: Math.min(1, swipeOffset / 30),
          }}
        >
          <Reply className="w-4 h-4 text-white" />
        </span>
      )}
      <div className="relative max-w-[78%] min-w-0">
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
                className="text-xs text-green-400 font-medium mb-1 hover:underline text-left flex items-center gap-1"
              >
                {message.sender.username}
                {(message.sender as any)?.isVerified && <VerifiedBadge size={12} />}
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
              <DisappearingMessage selfDestructAt={message.selfDestructAt}>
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
              </DisappearingMessage>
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
              {message._failed && onRetry && (
                <button
                  onClick={(e) => { e.stopPropagation(); onRetry(message); }}
                  aria-label="Retry sending message"
                  title="Not delivered — tap to retry"
                  className="flex items-center gap-1 text-red-400 hover:text-red-300 transition-colors"
                >
                  <AlertCircle className="w-4 h-4" />
                  <span className="text-[11px] font-medium">Retry</span>
                </button>
              )}
              {isOwn && !message._failed && (() => {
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

        {/* Desktop: hover side buttons (unchanged). Mobile uses the inline bar below. */}
        {!isMobile && (
          <div className={`absolute top-1/2 -translate-y-1/2 ${isOwn ? "left-0 -translate-x-full -ml-2" : "right-0 translate-x-full ml-2"} flex flex-col gap-1 transition-all ${showActions ? "opacity-100 translate-x-0" : "opacity-0 pointer-events-none md:opacity-0 md:group-hover:opacity-100 md:group-hover:pointer-events-auto md:group-hover:translate-x-0"}`}>
            <button
              onClick={() => setShowReactions(!showReactions)}
              aria-label="React to message"
              className="bg-[#1a1a1e]/90 rounded-full border border-white/10 hover:border-white/20 hover:bg-white/10 flex items-center justify-center shadow-md backdrop-blur-md active:scale-95 transition-all text-white/70 hover:text-white w-6 h-6"
              title="React"
            >
              <SmilePlus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setShowMenu(!showMenu)}
              className="bg-[#1a1a1e]/90 rounded-full border border-white/10 hover:border-white/20 hover:bg-white/10 flex items-center justify-center shadow-md backdrop-blur-md active:scale-95 transition-all text-white/70 hover:text-white w-6 h-6"
              title="More"
            >
              <MoreVertical className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Mobile: tap a message → icon bar docked to the bubble (never overflows). */}
        {isMobile && showActions && (
          <div ref={barRef} className={`flex items-center gap-1.5 mt-1.5 ${isOwn ? "justify-end" : "justify-start"}`}>
            {onReply && (
              <button
                onClick={() => { onReply(message); setShowActions(false); }}
                aria-label="Reply"
                className="w-9 h-9 rounded-full bg-[#1a1a1e]/95 border border-white/10 flex items-center justify-center text-white/80 active:scale-95 transition-all"
              >
                <Reply className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={() => setShowReactions((v) => !v)}
              aria-label="React"
              className="w-9 h-9 rounded-full bg-[#1a1a1e]/95 border border-white/10 flex items-center justify-center text-white/80 active:scale-95 transition-all"
            >
              <SmilePlus className="w-4 h-4" />
            </button>
            {onForward && (
              <button
                onClick={() => { onForward(message); setShowActions(false); }}
                aria-label="Forward"
                className="w-9 h-9 rounded-full bg-[#1a1a1e]/95 border border-white/10 flex items-center justify-center text-white/80 active:scale-95 transition-all"
              >
                <Forward className="w-4 h-4" />
              </button>
            )}
            {onBranch && (
              <button
                onClick={() => { onBranch(message.id); setShowActions(false); }}
                aria-label="Branch"
                className="w-9 h-9 rounded-full bg-[#1a1a1e]/95 border border-white/10 flex items-center justify-center text-white/80 active:scale-95 transition-all"
              >
                <GitBranch className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={() => { setShowMenu(true); }}
              aria-label="More actions"
              className="w-9 h-9 rounded-full bg-[#1a1a1e]/95 border border-white/10 flex items-center justify-center text-white/80 active:scale-95 transition-all"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          </div>
        )}

        {showReactions && (
          <ReactionQueries
            messageId={message.id}
            onReaction={(msgId, emoji) => { onReact(msgId, emoji); setShowReactions(false); }}
            onClose={() => setShowReactions(false)}
          />
        )}

        {/* Desktop: popup menu. Mobile: bottom sheet (a side popup would clip off-screen). */}
        {showMenu && !isMobile && (
          <div
            ref={menuRef}
            className={`absolute top-0 ${isOwn ? "right-full mr-2" : "left-full ml-2"} -translate-y-0 bg-[#17171c]/95 rounded-2xl shadow-2xl border border-white/10 backdrop-blur-xl z-20 py-1.5 min-w-[180px]`}
          >
            {menuItems.filter((i) => i.show).map((item) => (
              <button
                key={item.key}
                onClick={() => { item.onTap(); setShowMenu(false); }}
                className={`w-full px-3 py-2 text-left text-sm hover:bg-gray-700 flex items-center gap-2 ${item.danger ? "text-red-400" : "text-gray-200"}`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </div>
        )}

        {showMenu && isMobile && (
          <div className="fixed inset-0 z-50 flex items-end justify-center" onClick={() => setShowMenu(false)} role="dialog" aria-label="Message actions">
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
            <div
              ref={menuRef}
              className="relative w-full bg-gray-900 border-t border-gray-800 rounded-t-3xl p-3 pb-8 animate-slideIn max-h-[70vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-12 h-1.5 bg-gray-700 rounded-full mx-auto mb-2" />
              {menuItems.filter((i) => i.show).map((item) => (
                <button
                  key={item.key}
                  onClick={() => { item.onTap(); setShowMenu(false); setShowActions(false); }}
                  className={`w-full px-4 py-3 text-left text-[15px] rounded-xl active:bg-white/10 flex items-center gap-3 ${item.danger ? "text-red-400" : "text-white"}`}
                >
                  <span className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center flex-shrink-0">
                    {item.icon}
                  </span>
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
