"use client";

import { Message } from "@/lib/types";
import { resolveMediaUrl } from "@/lib/media";
import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { MapPin, GitBranch, Bell, Bookmark, Languages, Timer, Pin, Pencil, Repeat, Reply, Forward, MoreVertical, Check, CheckCheck, Star, SmilePlus, AlertCircle, Trash2, Copy } from "lucide-react";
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
import PollMessage from "./PollMessage";
import PaymentMessage from "./PaymentMessage";

interface MessageBubbleProps {
  message: Message;
  isOwn: boolean;
  onReact: (messageId: string, emoji: string) => void;
  onImageClick?: (url: string) => void;
  onVideoClick?: (url: string) => void;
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
  chatId?: string;
  currentUserId?: string;
}

function tryParsePayment(text: string | null): { amount: number; note?: string | null; currency?: string } | null {
  if (!text) return null;
  const t = text.trim();
  if (!t.startsWith("{")) return null;
  try {
    const v = JSON.parse(t);
    if (v && v.type === "payment" && typeof v.amount === "number") return v;
    return null;
  } catch {
    return null;
  }
}

export default function MessageBubble({
  message, isOwn, onReact, onImageClick, onVideoClick, onSenderTap, showSender,
  onEdit, onDelete, onForward, onStar, onReply, onPin, searchHighlight, isPinned, isStarred, decryptedText, isHighlighted,
  temporalZone, onBranch, onNudge, onSaved, onTranslate, onSelfDestruct, isSaved,
  isFirstInGroup = true, isLastInGroup = true, translatedText, onClearTranslation, onRetry,
  chatId, currentUserId,
}: MessageBubbleProps) {
  const { isApple, isMobile } = useDeviceContext();
  const [showReactions, setShowReactions] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showActions, setShowActions] = useState(false);
  /** Viewport coords for the desktop popup menu; null while closed. */
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const longPressTimer = useRef<NodeJS.Timeout | null>(null);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  /**
   * Chrome emits touch-derived mouse events (mousedown/mouseup/click) when a
   * finger lifts. A long-press opens the sheet *under the finger*, so those
   * events land on the just-mounted backdrop and would dismiss it instantly.
   * Set when a gesture opened the menu; cleared on the next touchstart.
   */
  const suppressCompatMouse = useRef(false);
  const menuOpenedDuringTouch = useRef(false);
  const [swipeOffset, setSwipeOffset] = useState(0);

  /** True only for mouse events synthesized from a touch (not real mice). */
  const isTouchDerivedMouse = (e: Event) =>
    !!(e as MouseEvent & { sourceCapabilities?: { firesTouchEvents?: boolean } })
      .sourceCapabilities?.firesTouchEvents;

  useEffect(() => {
    const handleInteraction = (e: Event) => {
      if (e.type === "touchstart") {
        // A new gesture starts, so compatibility mouse events from the
        // previous gesture can no longer arrive.
        suppressCompatMouse.current = false;
      }
      if (e.type === "mousedown" && suppressCompatMouse.current && isTouchDerivedMouse(e)) {
        return;
      }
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

  /**
   * Viewport-safe menu positioning. Desktop uses a fixed popup, mobile a
   * full-screen sheet, so the popup path only needs anchored coordinates
   * that are clamped inside the window regardless of bubble position.
   */
  const openMenuAt = (
    anchor: { left: number; right: number; top: number; bottom: number },
    forceRightSide = false,
  ) => {
    const estW = 200;
    const items = menuItems.filter((i) => i.show).length || 1;
    const estH = Math.min(items, 10) * 40 + 14;
    const px = window.innerWidth;
    const py = window.innerHeight;
    let left = forceRightSide
      ? anchor.right + 8
      : isOwn
      ? anchor.left - estW - 8
      : anchor.right + 8;
    if (left + estW > px - 8) left = px - estW - 8;
    if (left < 8) left = 8;
    const top = Math.max(8, Math.min(anchor.top, py - estH - 8));
    setMenuPos({ top, left });
    setShowMenu(true);
  };

  const handleCopy = async () => {
    const text = decryptedText || message.text || "";
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback for insecure contexts / permissions that deny clipboard API.
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch { /* give up silently */ }
      document.body.removeChild(ta);
    }
  };

  const focusMenuItem = (index: number) => {
    const buttons = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]');
    buttons?.[index]?.focus();
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent) => {
    const buttons = menuRef.current
      ? Array.from(menuRef.current.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
      : [];
    const count = buttons.length;
    const currentIndex = buttons.findIndex((b) => b === document.activeElement);
    switch (e.key) {
      case "Escape":
        e.stopPropagation();
        setShowMenu(false);
        setShowActions(false);
        break;
      case "ArrowDown":
        e.preventDefault();
        if (count > 0) focusMenuItem(currentIndex < 0 ? 0 : (currentIndex + 1) % count);
        break;
      case "ArrowUp":
        e.preventDefault();
        if (count > 0) focusMenuItem(currentIndex < 0 ? count - 1 : (currentIndex - 1 + count) % count);
        break;
      case "Home":
        e.preventDefault();
        if (count > 0) focusMenuItem(0);
        break;
      case "End":
        e.preventDefault();
        if (count > 0) focusMenuItem(count - 1);
        break;
    }
  };

  // Focus the first action when the menu opens so keyboard users land inside.
  useEffect(() => {
    if (!showMenu) return;
    focusMenuItem(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showMenu]);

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
              className="w-full text-left text-xs px-3 py-1.5 rounded-2xl border border-white/10 bg-white/[0.04] text-white/40 italic cursor-pointer"
            >
              {message.replyTo.sender?.username}: {message.replyTo.text?.slice(0, 50) || "Media"}
            </button>
          )}
          <div className="rounded-2xl px-4 py-2.5 italic text-sm bg-white/[0.04] border border-white/[0.07] text-white/35 backdrop-blur-md">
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
        <div className={`rounded-xl overflow-hidden mt-2 border ${isOwn ? "bg-black/20 border-white/15" : "bg-white/[0.04] border-white/10"}`}>
          {preview.image && (
            <img src={preview.image} alt="" className="w-full h-28 object-cover" />
          )}
          <div className="px-3 py-2">
            {preview.siteName && <p className="text-[10px] text-white/40 uppercase tracking-wide">{preview.siteName}</p>}
            {preview.title && <p className="text-xs font-medium mt-0.5 text-white/90">{preview.title}</p>}
            {preview.description && <p className="text-[11px] text-white/50 mt-0.5 line-clamp-2">{preview.description}</p>}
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
      <a href={url} target="_blank" rel="noopener noreferrer"
        onClick={(e) => { e.stopPropagation(); openMediaUrlInApp(e, url); }}
        className={`block rounded-xl overflow-hidden mt-2 border transition-colors hover:opacity-90 ${isOwn ? "bg-black/20 border-white/15" : "bg-white/[0.04] border-white/10"}`}>
        <div className="px-3 py-2">
          <p className="text-[10px] text-white/60 font-medium uppercase tracking-wide">{hostname}</p>
          <p className="text-xs text-white/50 mt-0.5 truncate">{url}</p>
        </div>
      </a>
    );
  };

  /**
   * Cloudinary/media URLs pasted in text must open in the in-app viewer,
   * never the Android system browser (target="_blank" falls through to it).
   */
  const mediaKindOfUrl = (url: string): "image" | "video" | null => {
    const clean = url.split("?")[0].toLowerCase();
    if (/\.(jpe?g|png|gif|webp|heic|heif|bmp|svg)$/.test(clean)) return "image";
    if (/\.(mp4|webm|mov|mkv|3gp|3g2|m4v)$/.test(clean)) return "video";
    if (clean.includes("/video/upload/")) return "video";
    if (clean.includes("/image/upload/")) return "image";
    return null;
  };

  const openMediaUrlInApp = (e: React.MouseEvent, url: string) => {
    const kind = mediaKindOfUrl(url);
    if (kind === "image" && onImageClick) {
      e.preventDefault();
      onImageClick(url);
    } else if (kind === "video" && onVideoClick) {
      e.preventDefault();
      onVideoClick(url);
    }
  };

  const renderContent = () => {
    const rawText = decryptedText || message.text || "";
    const payment = tryParsePayment(rawText);

    // Payment receipt card (server stores payments as JSON text payloads)
    if (payment) {
      return (
        <PaymentMessage
          payment={{
            amount: payment.amount,
            note: payment.note || null,
            direction: isOwn ? "sent" : "received",
            senderName: isOwn ? undefined : message.sender?.username,
            recipientName: isOwn ? undefined : undefined,
            createdAt: message.createdAt,
          }}
        />
      );
    }

    // Poll card (inline voting, scoped to this message's own poll)
    if (message.type === "poll") {
      if (!chatId) {
        return <p className="text-sm text-white/80">Poll — open the chat to vote.</p>;
      }
      return (
        <div className="min-w-[220px] max-w-[300px]">
          <PollMessage chatId={chatId} currentUserId={currentUserId} compact pollId={(message as any).pollId ?? null} />
        </div>
      );
    }

    switch (message.type) {
      case "location":
      case "contact":
      case "image":
      case "video":
      case "audio":
      case "file":
        return <MediaMessage message={message} onImageClick={onImageClick} onVideoClick={onVideoClick} />;
      default:
        const displayText = decryptedText || message.text || "";
        const content = searchHighlight ? highlightText(displayText) : renderFormattedText(displayText);
        return (
          <>
            <p className="text-[14.5px] leading-[1.55] whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{message.spoiler ? <SpoilerMessage>{content}</SpoilerMessage> : content}</p>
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
      { regex: /`([^`]+)`/g, render: (c, i) => <code key={i} className="bg-black/30 px-1 rounded text-xs font-mono">{c}</code> },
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
      let last = 0;
      let m: RegExpExecArray | null;
      linkMention.lastIndex = 0;
      while ((m = linkMention.exec(node as string)) !== null) {
        if (m.index > last) parts.push((node as string).slice(last, m.index));
        if (m[1]) {
          const url = m[1];
          parts.push(
            <a key={`l${m.index}`} href={url} target="_blank" rel="noopener noreferrer"
              onClick={(e) => { e.stopPropagation(); openMediaUrlInApp(e, url); }}
              className={isOwn ? "text-white underline decoration-white/50 underline-offset-2 hover:decoration-white" : "text-[#8db4ff] underline decoration-[#8db4ff]/40 underline-offset-2 hover:decoration-[#8db4ff]"}>{url}</a>
          );
        } else if (m[2]) {
          parts.push(
            <span key={`m${m.index}`} className={isOwn ? "text-white font-medium bg-black/25 px-1 rounded" : "text-[#8db4ff] font-medium bg-[#2f7bff]/10 px-1 rounded"}>@{m[2]}</span>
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
    if (message.quotedStatus) {
      const q = message.quotedStatus;
      const isVideo = q.mediaType === "video";
      return (
        <div
          role="button"
          tabIndex={0}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => { if (e.key === "Enter") e.stopPropagation(); }}
          className={`w-full text-left text-xs px-3 py-2 rounded-xl mb-1.5 transition-colors flex items-center gap-2.5 overflow-hidden border-l-[3px] ${isOwn ? "bg-black/25 border-white/60" : "bg-white/[0.05] border-[#5b93ff]"}`}
        >
          {/* Status thumbnail (image/video frame) or the status background. */}
          {q.mediaUrl ? (
            isVideo ? (
              <span className="relative w-10 h-10 rounded-lg overflow-hidden flex-shrink-0 bg-black/40 flex items-center justify-center">
                <video src={resolveMediaUrl(q.mediaUrl)} muted playsInline className="w-full h-full object-cover" />
                <span className="absolute text-white/90 text-base leading-none">▶</span>
              </span>
            ) : (
              <img
                src={resolveMediaUrl(q.mediaUrl)}
                alt=""
                className="w-10 h-10 rounded-lg object-cover flex-shrink-0"
              />
            )
          ) : (
            <span
              className="w-10 h-10 rounded-lg flex-shrink-0 flex items-center justify-center text-[9px] text-white/80 font-medium"
              style={{ backgroundColor: q.backgroundColor || "#16a34a" }}
            >
              Status
            </span>
          )}
          <div className="overflow-hidden min-w-0">
            <span className={`font-semibold text-[11px] tracking-wide ${isOwn ? "text-white/95" : "text-[#8db4ff]"}`}>
              {q.username}
            </span>
            <span className={`ml-1 text-[10px] ${isOwn ? "text-white/50" : "text-white/40"}`}>status</span>
            <span className={`truncate block text-[12px] leading-4 ${isOwn ? "text-white/70" : "text-white/55"}`}>
              {q.mediaUrl ? (isVideo ? "Video" : "Photo") : q.text?.slice(0, 80) || "Status"}
            </span>
          </div>
        </div>
      );
    }
    if (!message.replyTo) return null;
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={(e) => { e.stopPropagation(); }}
        onKeyDown={(e) => { if (e.key === "Enter") e.stopPropagation(); }}
        className={`w-full text-left text-xs px-3 py-2 rounded-xl mb-1.5 cursor-pointer transition-colors flex items-start gap-2 border-l-[3px] ${isOwn ? "bg-black/25 border-white/60" : "bg-white/[0.05] border-[#5b93ff]"}`}
      >
        <div className="overflow-hidden min-w-0">
          <span className={`font-semibold text-[11px] tracking-wide ${isOwn ? "text-white/95" : "text-[#8db4ff]"}`}>{message.replyTo.sender?.username}</span>
          <span className={`ml-1 truncate block text-[12px] leading-4 ${isOwn ? "text-white/70" : "text-white/55"}`}>{message.replyTo.text?.slice(0, 80) || "Media"}</span>
        </div>
      </div>
    );
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
    touchStartY.current = e.touches[0]?.clientY ?? null;
    menuOpenedDuringTouch.current = false;
    // Long-press opens the full action menu (bottom sheet on mobile).
    // Anchor to the bubble row's rect, captured synchronously.
    const rect = e.currentTarget.getBoundingClientRect();
    longPressTimer.current = setTimeout(() => {
      menuOpenedDuringTouch.current = true;
      openMenuAt(rect);
    }, 400);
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
    // The long-press already opened the sheet; ignore the synthetic mouse
    // events that follow this lift so the backdrop doesn't close it.
    if (menuOpenedDuringTouch.current) {
      suppressCompatMouse.current = true;
      menuOpenedDuringTouch.current = false;
    }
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
    ...(message.text ? [{ key: "copy", label: "Copy", icon: <Copy className="w-4 h-4" />, show: true, onTap: () => handleCopy() }] : []),
    ...(onForward ? [{ key: "forward", label: "Forward", icon: <Forward className="w-4 h-4" />, show: true, onTap: () => onForward(message) }] : []),
    ...(onBranch ? [{ key: "branch", label: "Branch", icon: <GitBranch className="w-4 h-4" />, show: true, onTap: () => onBranch(message.id) }] : []),
    ...(onNudge && !isOwn ? [{ key: "nudge", label: "Nudge", icon: <Bell className="w-4 h-4" />, show: true, onTap: () => onNudge(message.senderId) }] : []),
    ...(onSaved ? [{ key: "save", label: isSaved ? "Unsave" : "Save", icon: <Bookmark className="w-4 h-4" />, show: true, onTap: () => onSaved(message.id) }] : []),
    ...(onTranslate && message.text ? [{ key: "translate", label: translatedText ? "Hide translation" : "Translate", icon: <Languages className="w-4 h-4" />, show: true, onTap: () => onTranslate(message.id) }] : []),
    ...(onStar ? [{ key: "star", label: "Star", icon: <Star className="w-4 h-4" />, show: true, onTap: () => onStar(message.id) }] : []),
    ...(onPin ? [{ key: "pin", label: "Pin", icon: <Pin className="w-4 h-4" />, show: true, onTap: () => onPin(message.id) }] : []),
    ...(onEdit && isOwn && message.type === "text" ? [{ key: "edit", label: "Edit", icon: <Pencil className="w-4 h-4" />, show: true, onTap: () => onEdit(message) }] : []),
    ...(onSelfDestruct && isOwn ? [{ key: "destruct", label: "Self-Destruct", icon: <Timer className="w-4 h-4" />, show: true, onTap: () => onSelfDestruct(message.id) }] : []),
    ...(isOwn && message.edited && message.editHistory ? [{ key: "history", label: "Edit history", show: true, onTap: () => alert(JSON.stringify(JSON.parse(message.editHistory!), null, 2)) }] : []),
    ...(onDelete && isOwn ? [{ key: "del-all", label: "Delete for Everyone", danger: true, icon: <Trash2 className="w-4 h-4" />, show: true, onTap: () => onDelete(message.id, "everyone") }] : []),
    ...(onDelete ? [{ key: "del-me", label: "Delete for Me", danger: true, icon: <Trash2 className="w-4 h-4" />, show: true, onTap: () => onDelete(message.id, "me") }] : []),
  ];

  return (
    <div className={`relative flex ${isOwn ? "justify-end" : "justify-start"} ${isLastInGroup ? "mb-3" : "mb-1.5"} group ${isHighlighted ? "animate-pulse" : ""} animate-arrival-fade`}
      style={{ ...(isHighlighted ? { backgroundColor: "rgba(47,123,255,0.10)", borderRadius: "14px", padding: "4px", margin: "2px 0" } : {}), transform: swipeOffset ? `translateX(${swipeOffset}px)` : undefined, transition: swipeOffset ? "none" : "transform 160ms ease" }}
      data-message-id={message.id}
      onContextMenu={(e) => {
        // Claim the context menu on every platform: desktop right-click and
        // mobile long-press (which fires contextmenu) both open our menu
        // instead of the browser's native one / the text-selection popup.
        e.preventDefault();
        e.stopPropagation();
        openMenuAt({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }, true);
      }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onTouchMove={handleTouchMove}
    >
      {/* Swipe-to-reply progress cue */}
      {swipeOffset > 8 && onReply && (
        <span
          className="absolute left-1 top-1/2 z-10 w-8 h-8 rounded-full bg-[#2f7bff] flex items-center justify-center shadow-lg pointer-events-none"
          style={{
            transform: `translateY(-50%) scale(${Math.min(1, 0.5 + swipeOffset / 88)})`,
            opacity: Math.min(1, swipeOffset / 30),
          }}
        >
          <Reply className="w-4 h-4 text-white" />
        </span>
      )}
      <div className="relative max-w-[80%] sm:max-w-[70%] min-w-0">
        {isPinned && (
          <div className="text-[10px] text-amber-300/80 flex items-center gap-1 mb-1 px-1 font-medium tracking-wide">
            <Pin className="w-3 h-3" />
            Pinned
          </div>
        )}
        {/* Floating Flopram card — no WhatsApp tail. Incoming = dark glass/elevated, outgoing = deep electric blue gradient. */}
        <div
          role="button"
          tabIndex={0}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches) setShowActions((v) => !v); } }}
          onClick={() => { if (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches) setShowActions((v) => !v); }}
          className={`relative z-10 rounded-[18px] overflow-hidden ${
            isOwn
              ? "bg-gradient-to-br from-[#3b86ff] via-[#2f6bf0] to-[#1e4fc4] text-white border border-white/[0.14] shadow-[0_10px_28px_-14px_rgba(47,123,255,0.55),inset_0_1px_0_rgba(255,255,255,0.18)]"
              : "bg-[#101828]/85 text-[#f4f6fb] border border-white/[0.09] backdrop-blur-xl shadow-[0_10px_28px_-14px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.06)]"
          }`}>
          {/* Subtle top sheen for depth without glow overuse */}
          <span aria-hidden className={`pointer-events-none absolute inset-x-0 top-0 h-px ${isOwn ? "bg-white/25" : "bg-white/[0.08]"}`} />
          <div className="px-3.5 py-2.5">
            {/* Sender identification: header only on the first bubble of a
                group — continuation bubbles of the same sender stay uncluttered. */}
            {!isOwn && showSender && isFirstInGroup && (
              <button
                onClick={(e) => { e.stopPropagation(); onSenderTap?.(message.sender); }}
                className="text-xs text-[#8db4ff] font-semibold mb-1 hover:underline text-left flex items-center gap-1"
              >
                {message.sender.username}
                {(message.sender as any)?.isVerified && <VerifiedBadge size={12} />}
              </button>
            )}
            <ArchiveFog
              messageAge={(Date.now() - new Date(message.createdAt).getTime()) / 3600000}
              zoneDuration={temporalZone === "permanent" ? Infinity : temporalZone === "1h" ? 1 : temporalZone === "3d" ? 72 : temporalZone === "7d" ? 168 : temporalZone === "24h" ? 24 : temporalZone === "30d" ? 720 : Infinity}
            >
              {renderReply()}
              {message.forwardedFromId && (
                <p className={`text-[10px] italic mb-1.5 flex items-center gap-1 ${isOwn ? "text-white/65" : "text-white/40"}`}>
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
              <div className={`mt-1.5 px-2 py-1 rounded-lg text-[10px] flex items-center gap-1 ${isOwn ? "bg-black/25 text-white/80" : "bg-[#2f7bff]/10 text-[#8db4ff]"}`}>
                <MapPin className="w-3 h-3" /> {message.anchorLabel || "Anchored location"} ({message.anchorRadius || 50}m)
              </div>
            )}
            <div className={`flex items-center gap-1.5 mt-1.5 ${isOwn ? "justify-end" : "justify-start"}`}>
              {isStarred && (
                <Star className="w-3 h-3 text-amber-300" fill="currentColor" aria-label="Starred" />
              )}
              {message.edited && <span className={`text-[11px] mr-0.5 ${isOwn ? "text-white/60" : "text-white/35"}`}>(edited)</span>}
              <span
                title={new Date(message.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
                className={`text-[11px] tabular-nums ${isOwn ? "text-white/70" : "text-white/40"}`}
              >
                {time}
              </span>
              {message._failed && onRetry && (
                <button
                  onClick={(e) => { e.stopPropagation(); onRetry(message); }}
                  aria-label="Retry sending message"
                  title="Not delivered — tap to retry"
                  className={`flex items-center gap-1 transition-colors ${isOwn ? "text-white hover:text-white" : "text-red-400 hover:text-red-300"}`}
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
                    <Check className="w-4 h-4 text-white drop-shadow-[0_1px_2px_rgba(2,8,24,0.9)] animate-pulse" aria-label="Sending" strokeWidth={2.8} />
                  );
                }

                if (othersRead) {
                  return (
                    <CheckCheck className="w-[17px] h-[17px] text-white drop-shadow-[0_1px_2px_rgba(2,8,24,0.9)]" aria-label="Read" strokeWidth={2.8} />
                  );
                }

                return (
                  <CheckCheck className="w-[17px] h-[17px] text-[#d9eaff] drop-shadow-[0_1px_2px_rgba(2,8,24,0.9)]" aria-label="Sent" strokeWidth={2.8} />
                );
              })()}
            </div>
          </div>
        </div>

        {Object.keys(reactionCounts).length > 0 && (
          <div className={`flex gap-1 mt-1 ${isOwn ? "justify-end" : "justify-start"}`}>
            {Object.entries(reactionCounts).map(([emoji, count]) => (
              <span key={emoji} className="text-xs bg-[#0d1324]/90 rounded-full px-2 py-0.5 border border-white/10 shadow-md backdrop-blur-xl text-white/90">
                {emoji} {count > 1 ? count : ""}
              </span>
            ))}
          </div>
        )}

        {isOwn && <ContextAnchor messageId={message.id} isOwn={isOwn} />}

        {/* Desktop: hover side buttons. Mobile uses the inline bar below. */}
        {!isMobile && (
          <div className={`absolute top-1/2 -translate-y-1/2 ${isOwn ? "left-0 -translate-x-full -ml-2" : "right-0 translate-x-full ml-2"} flex flex-col gap-1 transition-all ${showActions ? "opacity-100 translate-x-0" : "opacity-0 pointer-events-none md:opacity-0 md:group-hover:opacity-100 md:group-hover:pointer-events-auto md:group-hover:translate-x-0"}`}>
            <button
              onClick={() => setShowReactions(!showReactions)}
              aria-label="React to message"
              className="bg-[#141a2e]/90 rounded-full border border-white/10 hover:border-white/20 hover:bg-white/10 flex items-center justify-center shadow-md backdrop-blur-md active:scale-95 transition-all text-white/70 hover:text-white w-6 h-6"
              title="React"
            >
              <SmilePlus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={(e) => {
                if (showMenu) {
                  setShowMenu(false);
                } else {
                  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                  openMenuAt(r);
                }
              }}
              aria-label="More actions"
              aria-haspopup="menu"
              aria-expanded={showMenu}
              className="bg-[#141a2e]/90 rounded-full border border-white/10 hover:border-white/20 hover:bg-white/10 flex items-center justify-center shadow-md backdrop-blur-md active:scale-95 transition-all text-white/70 hover:text-white w-6 h-6"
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
                className="w-9 h-9 rounded-full bg-[#141a2e]/95 border border-white/10 flex items-center justify-center text-white/80 active:scale-95 transition-all"
              >
                <Reply className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={() => setShowReactions((v) => !v)}
              aria-label="React"
              className="w-9 h-9 rounded-full bg-[#141a2e]/95 border border-white/10 flex items-center justify-center text-white/80 active:scale-95 transition-all"
            >
              <SmilePlus className="w-4 h-4" />
            </button>
            {onForward && (
              <button
                onClick={() => { onForward(message); setShowActions(false); }}
                aria-label="Forward"
                className="w-9 h-9 rounded-full bg-[#141a2e]/95 border border-white/10 flex items-center justify-center text-white/80 active:scale-95 transition-all"
              >
                <Forward className="w-4 h-4" />
              </button>
            )}
            {onBranch && (
              <button
                onClick={() => { onBranch(message.id); setShowActions(false); }}
                aria-label="Branch"
                className="w-9 h-9 rounded-full bg-[#141a2e]/95 border border-white/10 flex items-center justify-center text-white/80 active:scale-95 transition-all"
              >
                <GitBranch className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={() => { setShowMenu(true); }}
              aria-label="More actions"
              className="w-9 h-9 rounded-full bg-[#141a2e]/95 border border-white/10 flex items-center justify-center text-white/80 active:scale-95 transition-all"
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

        {/* Desktop: fixed popup clamped inside the viewport (no flip bugs at
            screen edges). Keyboard: arrow keys + Home/End + Escape. */}
        {showMenu && !isMobile && menuPos && (
          <div
            ref={menuRef}
            role="menu"
            aria-label="Message actions"
            onKeyDown={handleMenuKeyDown}
            style={{ top: menuPos.top, left: menuPos.left }}
            className="fixed bg-[#0d1324]/95 rounded-2xl shadow-2xl border border-white/10 backdrop-blur-xl z-50 py-1.5 min-w-[180px]"
          >
            {menuItems.filter((i) => i.show).map((item) => (
              <button
                key={item.key}
                role="menuitem"
                tabIndex={-1}
                onClick={() => { setShowMenu(false); setShowActions(false); setShowReactions(false); item.onTap(); }}
                className={`w-full px-3 py-2 text-left text-sm hover:bg-white/[0.06] focus:bg-white/[0.08] focus:outline-none flex items-center gap-2 ${item.danger ? "text-red-400" : "text-white/85"}`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </div>
        )}

        {showMenu && isMobile && typeof document !== "undefined" && createPortal(
          <div className="fixed inset-0 z-[100] flex items-end justify-center" onClick={(e) => {
            // Ignore the touch-derived click from the long-press that opened
            // this sheet: it belongs to the opening gesture, not to a tap on
            // the backdrop.
            if (suppressCompatMouse.current && isTouchDerivedMouse(e.nativeEvent)) return;
            setShowMenu(false);
          }} onContextMenu={(e) => e.preventDefault()} role="dialog" aria-modal="true" aria-label="Message actions" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setShowMenu(false); setShowActions(false); } }}>
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
            <div
              ref={menuRef}
              className="relative w-full sm:max-w-md bg-[#0d1324] border-t border-white/10 rounded-t-3xl p-3 animate-sheet-up overflow-y-auto overscroll-contain"
              style={{
                maxHeight: "min(80dvh, calc(100dvh - env(safe-area-inset-top, 0px) - 1rem))",
                paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 1rem)",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-12 h-1.5 bg-white/15 rounded-full mx-auto mb-2" />
              {menuItems.filter((i) => i.show).map((item) => (
                <button
                  key={item.key}
                  role="menuitem"
                  onClick={() => { setShowMenu(false); setShowActions(false); setShowReactions(false); item.onTap(); }}
                  className={`w-full px-4 py-3 text-left text-[15px] rounded-xl active:bg-white/10 flex items-center gap-3 ${item.danger ? "text-red-400" : "text-white"}`}
                >
                  <span className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center flex-shrink-0">
                    {item.icon}
                  </span>
                  {item.label}
                </button>
              ))}
            </div>
          </div>,
          document.body,
        )}
      </div>
    </div>
  );
}
