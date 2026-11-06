"use client";

import { useState, useRef, useEffect } from "react";
import {
  Megaphone,
  Plus,
  MessageCircle,
  MessageSquarePlus,
  Pin,
  VolumeX,
  Users,
  Lock,
  Archive,
  Search,
  User as UserIcon,
  X,
  Image as ImageIcon,
  Video,
  Mic,
  FileText,
  MapPin,
  BarChart3,
  CreditCard,
  Ghost,
  MoreHorizontal,
} from "lucide-react";
import { Chat, User, StatusGroup } from "@/lib/types";
import { businessNameOf } from "@/lib/business";
import { resolveMediaUrl } from "@/lib/media";
import { pushHardwareBackHandler } from "@/lib/hardwareBack";
import { useAuth } from "@/hooks/useAuth";
import ChatActionSheet, { ChatListAction } from "./mobile/ChatActionSheet";
import VerifiedBadge from "./VerifiedBadge";
import UserProfileModal from "./UserProfileModal";
import StatusViewer from "./StatusViewer";
import Tooltip from "./ui/Tooltip";
import FilterChip from "./ui/FilterChip";
import FlopramAvatar from "./ui/FlopramAvatar";
import FlopramButton from "./ui/FlopramButton";
import { Skeleton } from "./ui/Skeleton";

interface ConversationListProps {
  chats: Chat[];
  users: User[];
  activeChat: Chat | null;
  onSelectChat: (chat: Chat) => void;
  onSelectUser: (user: User) => void;
  onNewChat: () => void;
  onOpenGhost?: (roomId: string, code: string) => void;
  onOpenChambers?: () => void;
  onNewBroadcast?: () => void;
  onOpenSaved?: () => void;
  onOpenFolders?: () => void;
  activeFolder?: string | null;
  folders?: { id: string; name: string; emoji?: string }[];
  onSelectFolder?: (id: string | null) => void;
  typingUsers?: Record<string, { userId: string; username: string }>;
  statusGroups?: StatusGroup[];
  broadcastLists?: any[];
  onReplyToStatus?: (
    statusUserId: string,
    statusUsername: string,
    statusId?: string,
    text?: string,
    preview?: string
  ) => void;
  onStatusesViewed?: () => void;
  /** Phone long-press on a conversation → action sheet. Absent = no long-press. */
  onChatAction?: (action: ChatListAction, chat: Chat) => void;
  /** True while the first load is in flight — renders skeleton cards. */
  loading?: boolean;
}

type View = "all" | "unread" | "groups" | "archived" | "contacts";

function EmptyState({
  icon,
  title,
  sub,
  actionLabel,
  onAction,
}: {
  icon: React.ReactNode;
  title: string;
  sub: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-8 py-14 text-center animate-enter">
      <span className="w-20 h-20 rounded-full glass flex items-center justify-center mb-4 shadow-card">
        {icon}
      </span>
      <p className="text-h4 text-ink-primary">{title}</p>
      <p className="text-body-sm text-white/40 mt-1.5 max-w-[240px]">{sub}</p>
      {actionLabel && onAction && (
        <FlopramButton variant="accent" size="sm" className="mt-5" onClick={onAction}>
          {actionLabel}
        </FlopramButton>
      )}
    </div>
  );
}

function CardSkeletons({ count = 5 }: { count?: number }) {
  return (
    <div className="px-4 space-y-2.5 py-2" aria-hidden>
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="rounded-[20px] bg-white/[0.03] border border-white/[0.05] p-3 flex items-center gap-3"
        >
          <Skeleton className="w-12 h-12 rounded-full shrink-0" shimmer />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 rounded-full" style={{ width: `${55 + ((i * 37) % 30)}%` }} shimmer />
            <Skeleton className="h-2.5 rounded-full opacity-60" style={{ width: `${40 + ((i * 53) % 35)}%` }} shimmer />
          </div>
        </div>
      ))}
    </div>
  );
}

function dayBucketLabel(createdAt?: string): "New" | "Today" | "Yesterday" | "Earlier" {
  if (!createdAt) return "New";
  const d = new Date(createdAt);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = start(new Date()) - start(d);
  if (diff <= 0) return "Today";
  if (diff <= 86400000) return "Yesterday";
  return "Earlier";
}

/** Tiny feature-aware metadata, derived only from real chat data. */
function paymentOf(chat: Chat): { amount: number; note?: string | null } | null {
  const t = chat.lastMessage?.text;
  if (!t || !t.trim().startsWith("{")) return null;
  try {
    const v = JSON.parse(t);
    if (v && v.type === "payment" && typeof v.amount === "number") return v;
  } catch {}
  return null;
}

/**
 * Conversation-row preview text. Pure so it can be unit-tested directly.
 * Group messages attribute their sender (never ambiguous).
 */
export function previewTextOf(chat: Chat, userId?: string): string {
  const msg = chat.lastMessage;
  if (!msg) return chat.isGroup ? "Group space" : "No messages yet";
  if (msg.deletedForEveryone) return "This message was deleted";
  const pay = paymentOf(chat);
  if (pay) return pay.note || `Payment · $${Number(pay.amount).toFixed(2)}`;
  const typeLabel =
    msg.type === "image" ? "Photo"
    : msg.type === "video" ? "Video"
    : msg.type === "audio" ? "Voice note"
    : msg.type === "file" ? "Document"
    : msg.type === "poll" ? "Poll"
    : msg.type === "location" ? "Location"
    : msg.type === "contact" ? "Contact"
    : "Message";
  if (chat.isGroup && msg.sender?.id !== userId) {
    return `${msg.sender?.username?.split(" ")[0] || "Someone"}: ${msg.text ? msg.text : typeLabel}`;
  }
  if (chat.isGroup && msg.sender?.id === userId) {
    // Self-attribution mirrors the group prefix above so group previews
    // never read ambiguously.
    return `You: ${msg.text ? msg.text : typeLabel}`;
  }
  if (msg.text) return msg.text;
  return typeLabel;
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-5 pt-3 pb-1.5 text-[10px] font-semibold tracking-[0.2em] uppercase text-white/30">
      {children}
    </p>
  );
}

export default function ConversationList({
  chats,
  users,
  activeChat,
  onSelectChat,
  onSelectUser,
  onNewChat,
  onOpenGhost,
  onOpenChambers,
  onNewBroadcast,
  onOpenSaved,
  onOpenFolders,
  activeFolder,
  folders = [],
  onSelectFolder,
  typingUsers = {},
  statusGroups = [],
  broadcastLists = [],
  onReplyToStatus,
  onStatusesViewed,
  onChatAction,
  loading = false,
}: ConversationListProps) {
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [view, setView] = useState<View>("all");
  const [profileUser, setProfileUser] = useState<User | null>(null);
  const [statusQueue, setStatusQueue] = useState<{ groups: StatusGroup[]; start: number } | null>(null);
  const [sheetChat, setSheetChat] = useState<Chat | null>(null);
  const [showComposeMenu, setShowComposeMenu] = useState(false);
  const [searchVisible, setSearchVisible] = useState(true);
  const [isNarrowViewport, setIsNarrowViewport] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listScrollRef = useRef<HTMLDivElement>(null);
  const longPressTimer = useRef<NodeJS.Timeout | null>(null);
  const longPressFired = useRef(false);
  const touchOrigin = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(max-width: 767px)");
    const updateViewport = () => setIsNarrowViewport(media.matches);
    updateViewport();
    media.addEventListener("change", updateViewport);
    return () => media.removeEventListener("change", updateViewport);
  }, []);

  const handleListScroll = () => {
    if (!isNarrowViewport) return;
    const atTop = (listScrollRef.current?.scrollTop ?? 0) <= 8;
    const searchFocused = document.activeElement === searchInputRef.current;
    setSearchVisible(atTop || searchFocused || search.trim().length > 0);
  };

  // Native back closes the chat action sheet first (shell dispatcher).
  useEffect(() => {
    if (!sheetChat) return;
    return pushHardwareBackHandler(() => setSheetChat(null));
  }, [sheetChat]);

  const clearLongPress = () => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = null;
    touchOrigin.current = null;
  };

  const onRowTouchStart = (chat: Chat) => (e: React.TouchEvent) => {
    if (!onChatAction) return;
    const t = e.touches[0];
    touchOrigin.current = { x: t.clientX, y: t.clientY };
    longPressFired.current = false;
    longPressTimer.current = setTimeout(() => {
      longPressFired.current = true;
      setSheetChat(chat);
      try { navigator.vibrate?.(15); } catch {}
    }, 450);
  };

  const onRowTouchMove = (e: React.TouchEvent) => {
    if (!longPressTimer.current || !touchOrigin.current) return;
    const t = e.touches[0];
    if (Math.hypot(t.clientX - touchOrigin.current.x, t.clientY - touchOrigin.current.y) > 10) {
      clearLongPress();
    }
  };

  const onRowClick = (chat: Chat) => () => {
    // A long-press that opened the sheet must not also open the chat.
    if (longPressFired.current) {
      longPressFired.current = false;
      return;
    }
    onSelectChat(chat);
  };

  const unviewedUserIds = new Set(statusGroups.filter((g) => !g.allViewed).map((g) => g.userId));
  const groupHasUnviewed = (chat: Chat) =>
    chat.isGroup && chat.members.some((m) => m.id !== user?.id && unviewedUserIds.has(m.id));
  const openStatusFor = (userId: string) => {
    const queue = statusGroups.filter((g) => g.userId !== user?.id && !g.allViewed);
    const idx = queue.findIndex((g) => g.userId === userId);
    if (idx < 0) return false;
    setStatusQueue({ groups: queue, start: idx });
    return true;
  };

  const q = search.trim().toLowerCase();
  const isSearching = q.length > 0;

  const filteredChats = chats.filter(
    (c) =>
      !q ||
      c.name?.toLowerCase().includes(q) ||
      c.members.some((m) => m.username.toLowerCase().includes(q))
  );

  const matchingChats = filteredChats.filter((chat) => {
    const isArchived = (chat as any).myArchived === true;
    if (view === "archived") return isArchived;
    if (isArchived) return false;
    if (view === "unread") return (chat.unreadCount || 0) > 0;
    if (view === "groups") return chat.isGroup;
    return true;
  });

  const sortedChats = [...matchingChats].sort((a, b) => {
    const aPinned = a.pinnedMessageId ? 1 : 0;
    const bPinned = b.pinnedMessageId ? 1 : 0;
    if (aPinned !== bPinned) return bPinned - aPinned;
    const aTime = a.lastMessage ? new Date(a.lastMessage.createdAt).getTime() : 0;
    const bTime = b.lastMessage ? new Date(b.lastMessage.createdAt).getTime() : 0;
    return bTime - aTime;
  });

  // Flopram timeline: live conversations surface first, then recency.
  const isLive = (c: Chat) => !!typingUsers[c.id] || (c.unreadCount || 0) > 0;
  const activeNow = !isSearching ? sortedChats.filter(isLive) : [];
  const settled = !isSearching ? sortedChats.filter((c) => !isLive(c)) : sortedChats;
  const recentSet = new Set(
    settled
      .filter((c) => {
        const b = dayBucketLabel(c.lastMessage?.createdAt);
        return b === "New" || b === "Today" || b === "Yesterday";
      })
      .map((c) => c.id)
  );
  const recent = settled.filter((c) => recentSet.has(c.id));
  const earlier = settled.filter((c) => !recentSet.has(c.id));

  const filteredUsers = users.filter((u) => !q || u.username.toLowerCase().includes(q));
  const unreadChats = chats.filter((chat) => (chat.unreadCount || 0) > 0 && !(chat as any).myArchived);

  const getChatName = (chat: Chat) => {
    if (chat.name) return chat.name;
    const businessName = businessNameOf(chat);
    if (businessName) return businessName;
    const other = chat.members.find((m) => m.id !== user?.id);
    return other?.username || "Unknown";
  };
  const getChatAvatar = (chat: Chat) => {
    if (chat.avatar) return resolveMediaUrl(chat.avatar);
    if (!chat.isGroup) {
      const other = chat.members.find((m) => m.id !== user?.id);
      return resolveMediaUrl(other?.avatar);
    }
    return "";
  };
  const isChatVerified = (chat: Chat) => {
    if (chat.isGroup) return false;
    const other = chat.members.find((m) => m.id !== user?.id);
    return !!(other as any)?.isVerified;
  };
  const getMyMember = (chat: Chat) => chat.members.find((m) => m.id === user?.id);
  const isMuted = (chat: Chat) => getMyMember(chat)?.isMuted || false;
  const isPrivateChat = (chat: Chat) =>
    (!!chat.disappearingMessagesDuration && chat.disappearingMessagesDuration > 0) ||
    (!!chat.temporalZone && chat.temporalZone !== "permanent");

  const formatTime = (dateStr: string) => {
    const d = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - d.getTime();
    if (diff < 86400000) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  };
  const formatLastSeen = (dateStr?: string) => {
    if (!dateStr) return "";
    const d = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - d.getTime();
    if (diff < 60000) return "just now";
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
    return d.toLocaleDateString();
  };
  const previewOf = (chat: Chat) => previewTextOf(chat, user?.id);
  const typeHintOf = (chat: Chat): { Icon: typeof ImageIcon; label: string } | null => {
    const msg = chat.lastMessage;
    if (!msg) return null;
    if (paymentOf(chat)) return { Icon: CreditCard, label: "Payment" };
    switch (msg.type) {
      case "image": return { Icon: ImageIcon, label: "Photo" };
      case "video": return { Icon: Video, label: "Video" };
      case "audio": return { Icon: Mic, label: "Voice" };
      case "file": return { Icon: FileText, label: "File" };
      case "location": return { Icon: MapPin, label: "Location" };
      case "poll": return { Icon: BarChart3, label: "Poll" };
      default: return null;
    }
  };

  const rail: { id: View; label: string }[] = [
    { id: "all", label: "All" },
    { id: "unread", label: "Unread" },
    { id: "groups", label: "Groups" },
    { id: "archived", label: "Archived" },
    { id: "contacts", label: "Contacts" },
  ];

  const renderTile = (chat: Chat) => {
    const typing = typingUsers[chat.id];
    const muted = isMuted(chat);
    const hasUnread = (chat.unreadCount || 0) > 0;
    const hasPinned = !!chat.pinnedMessageId;
    const isActive = activeChat?.id === chat.id;
    const otherUser = !chat.isGroup ? chat.members.find((m) => m.id !== user?.id) : null;
    const hasRing = !!((otherUser && unviewedUserIds.has(otherUser.id)) || groupHasUnviewed(chat));
    const isPrivate = isPrivateChat(chat);
    const hint = typeHintOf(chat);
    const handleAvatarTap = (e: React.MouseEvent) => {
      e.stopPropagation();
      if (otherUser) {
        if (openStatusFor(otherUser.id)) return;
      } else if (chat.isGroup) {
        const firstUnviewed = chat.members.find((m) => m.id !== user?.id && unviewedUserIds.has(m.id));
        if (firstUnviewed && openStatusFor(firstUnviewed.id)) return;
      }
      onSelectChat(chat);
    };
    return (
      <div
        key={chat.id}
        role="button"
        tabIndex={0}
        onClick={onRowClick(chat)}
        onTouchStart={onRowTouchStart(chat)}
        onTouchMove={onRowTouchMove}
        onTouchEnd={clearLongPress}
        onTouchCancel={clearLongPress}
        onKeyDown={(e) => { if (e.key === "Enter") onSelectChat(chat); }}
        className="px-3 py-[2px] md:px-4 md:py-[3px] cursor-pointer select-none"
      >
        <div
          className={`relative overflow-hidden flex gap-2.5 md:gap-3 p-2.5 md:p-3 rounded-[18px] md:rounded-[20px] border transition-all duration-200 active:scale-[0.98] ${
            isActive || hasUnread
              ? "bg-gradient-to-br from-sky-500/[0.10] via-white/[0.03] to-transparent border-sky-300/20 shadow-[0_10px_28px_-14px_rgba(56,189,248,0.4)]"
              : "bg-white/[0.025] border-white/[0.06] active:bg-white/[0.05]"
          }`}
        >
          <button
            onClick={handleAvatarTap}
            aria-label={hasRing ? `View ${getChatName(chat)} status updates` : `Open chat with ${getChatName(chat)}`}
            className="flex-shrink-0 cursor-pointer rounded-full flopram-focus self-start mt-0.5"
          >
            <FlopramAvatar
              username={getChatName(chat)}
              src={getChatAvatar(chat) || undefined}
              size="md"
              ring={hasRing}
              online={otherUser ? !!otherUser.online : null}
              showStatus={!!otherUser}
            />
          </button>
          <div className="flex-1 min-w-0 py-px">
            <div className="flex items-baseline gap-1.5">
              {hasPinned && <Pin className="w-3 h-3 flex-shrink-0 text-sky-300/60 self-center" />}
              <span className={`text-[15px] truncate ${hasUnread ? "font-semibold text-ink-primary" : "font-medium text-white/85"}`}>
                {getChatName(chat)}
              </span>
              {isChatVerified(chat) && <VerifiedBadge size={13} />}
              <span className="ml-auto flex-shrink-0 text-[11px] tabular-nums text-white/30 pl-2">
                {chat.lastMessage ? formatTime(chat.lastMessage.createdAt) : ""}
              </span>
            </div>
            <div className="flex items-center gap-2 mt-[3px]">
              <p className={`text-[14px] truncate flex-1 ${hasUnread ? "text-white/80" : "text-white/40"}`}>
                {typing ? (
                  <span className="inline-flex items-center gap-1 text-sky-300 font-medium">
                    <span>{typing.username} typing</span>
                    <span className="inline-flex items-end gap-0.5 h-3">
                      <i className="w-1 h-1 rounded-full bg-current animate-bounce" />
                      <i className="w-1 h-1 rounded-full bg-current animate-bounce [animation-delay:150ms]" />
                      <i className="w-1 h-1 rounded-full bg-current animate-bounce [animation-delay:300ms]" />
                    </span>
                  </span>
                ) : (
                  previewOf(chat)
                )}
              </p>
              {hasUnread && (
                <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-gradient-to-br from-sky-400 to-brand-500 text-[#020409] text-[11px] font-bold flex items-center justify-center flex-shrink-0">
                  {chat.unreadCount! > 99 ? "99+" : chat.unreadCount}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 mt-1 text-[11px] text-white/30">
              {!chat.isGroup && chat.business && (
                <span className="inline-flex items-center gap-1 text-sky-300/80 font-medium">
                  Business
                </span>
              )}
              {isPrivate && (
                <span className="inline-flex items-center gap-1 text-sky-300/80 font-medium">
                  <Lock className="w-3 h-3" /> Private
                </span>
              )}
              {hint && (
                <span className="inline-flex items-center gap-1">
                  <hint.Icon className="w-3 h-3" /> {hint.label}
                </span>
              )}
              {chat.isGroup && (
                <span className="inline-flex items-center gap-1">
                  <Users className="w-3 h-3" /> {chat.members.length}
                </span>
              )}
              {!chat.isGroup && otherUser && (
                <span className={otherUser.online ? "text-emerald-300/80" : undefined}>
                  {otherUser.online ? "Online" : (formatLastSeen(otherUser.lastSeen) || "Away")}
                </span>
              )}
              {muted && (
                <span className="ml-auto inline-flex items-center gap-1">
                  <VolumeX className="w-3 h-3" /> Muted
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const emptyForView = () => {
    if (isSearching) {
      return (
        <EmptyState
          icon={<Search className="w-7 h-7 text-white/25" />}
          title={`No results for “${search.trim()}”`}
          sub="Try another name, word or channel."
          actionLabel="Clear search"
          onAction={() => setSearch("")}
        />
      );
    }
    switch (view) {
      case "unread":
        return (
          <EmptyState
            icon={<MessageCircle className="w-7 h-7 text-sky-300/70" />}
            title="All caught up"
            sub="Every conversation is read. Enjoy the quiet."
            actionLabel="Show all"
            onAction={() => setView("all")}
          />
        );
      case "groups":
        return (
          <EmptyState
            icon={<Users className="w-7 h-7 text-white/25" />}
            title="No groups yet"
            sub="Gather your people into one buzzing room."
            actionLabel="New chat"
            onAction={onNewChat}
          />
        );
      case "archived":
        return (
          <EmptyState
            icon={<Archive className="w-7 h-7 text-white/25" />}
            title="No archived chats"
            sub="Tuck quiet conversations away with a long press."
          />
        );
      case "contacts":
        return (
          <EmptyState
            icon={<UserIcon className="w-7 h-7 text-white/25" />}
            title="No contacts found"
            sub="Invite people to start something new."
          />
        );
      default:
        return (
          <EmptyState
            icon={<MessageCircle className="w-7 h-7 text-white/25" />}
            title="No conversations yet"
            sub="Start something worth saying."
            actionLabel="New chat"
            onAction={onNewChat}
          />
        );
    }
  };

  return (
    <div className="relative w-full h-full min-h-0 flex flex-col animate-enter">
      <div className="relative z-10 flex-shrink-0 px-3 md:px-4 pt-1.5 md:pt-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="hidden md:block min-w-0 text-ink-primary font-bold tracking-tight leading-none text-[28px]">Chats</h2>
          <button
            onClick={onNewChat}
            aria-label="New conversation"
            title="New conversation"
            className="hidden md:flex h-9 px-2.5 rounded-full bg-white/[0.05] border border-white/10 items-center gap-1.5 text-white/70 hover:text-ink-primary hover:bg-white/10 active:scale-95 transition-all flopram-focus flex-shrink-0"
          >
            <Plus className="w-4 h-4" strokeWidth={2.2} aria-hidden />
            <span className="text-xs font-medium whitespace-nowrap">New chat</span>
          </button>
        </div>
        <div className="hidden md:flex mt-1 min-w-0 items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-xs text-white/40">
            Your private conversations
            {unreadChats.length > 0 && (
              <span className="text-sky-300/90 font-medium"> · {unreadChats.length} unread</span>
            )}
          </p>
          <div className="flex flex-shrink-0 items-center gap-1">
            {onOpenSaved && (
              <button
                onClick={onOpenSaved}
                aria-label="Open Private Vault"
                title="Private Vault"
                className="h-8 px-2 rounded-full bg-white/[0.05] border border-white/10 flex items-center gap-1 text-white/70 hover:text-ink-primary hover:bg-white/10 active:scale-95 transition-all flopram-focus"
              >
                <Lock className="w-3.5 h-3.5 text-sky-300" aria-hidden />
                <span className="text-[11px] font-medium whitespace-nowrap">Private Vault</span>
              </button>
            )}
          </div>
        </div>
        <div
          aria-hidden={!searchVisible && isNarrowViewport}
          className={`overflow-hidden transition-[max-height,opacity,margin] duration-200 md:mt-2.5 ${
            searchVisible || !isNarrowViewport
              ? "mt-1.5 max-h-[52px] opacity-100"
              : "mt-0 max-h-0 opacity-0 pointer-events-none"
          }`}
        >
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="w-4 h-4 text-white/30 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden />
              <input
                ref={searchInputRef}
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onFocus={() => setSearchVisible(true)}
                placeholder="Search anything..."
                aria-label="Search conversations, people, channels"
                tabIndex={searchVisible || !isNarrowViewport ? 0 : -1}
                className="w-full h-[46px] pl-11 pr-10 rounded-[16px] bg-white/[0.04] border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] text-ink-primary text-[14px] placeholder:text-white/30 focus:outline-none focus:border-cyan-300/30 focus:bg-white/[0.06] transition-colors"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white/10 flex items-center justify-center text-white/60 hover:text-ink-primary active:scale-95 transition-all"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              onClick={() => setShowComposeMenu((v) => !v)}
              aria-label={showComposeMenu ? "Close more chat actions" : "More chat actions"}
              aria-expanded={showComposeMenu}
              title="More chat actions"
              className="w-[46px] h-[46px] rounded-[16px] bg-white/[0.05] border border-white/10 flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 active:scale-95 transition-all flopram-focus flex-shrink-0"
            >
              <MoreHorizontal className="w-5 h-5" aria-hidden />
            </button>
          </div>
        </div>
        {/* Filters and folders share one scroll rail; All stays pinned as it scrolls. */}
        <div className="mt-1.5 md:mt-2 flex min-w-0 max-w-full gap-1 overflow-x-auto overscroll-x-contain pb-1 -mx-1 px-1" role="group" aria-label="Conversation filters and folders">
          {rail.map((f, index) => {
            const selected = view === f.id;
            return (
              <button
                key={f.id}
                aria-pressed={selected}
                onClick={() => {
                  setView(f.id);
                  if (f.id === "all") onSelectFolder?.(null);
                }}
                className={`h-8 px-3 rounded-full text-[13px] whitespace-nowrap transition-all duration-200 active:scale-95 flopram-focus flex-shrink-0 ${
                  index === 0 ? "sticky left-0 z-10 bg-[#050812]" : ""
                } ${
                  selected
                    ? "bg-white text-black font-semibold"
                    : "text-white/45 hover:text-white/75 font-medium"
                }`}
              >
                {f.label}
              </button>
            );
          })}
          {folders.map((f) => (
            <FilterChip
              key={f.id}
              selected={activeFolder === f.id}
              onClick={() => {
                setView("all");
                onSelectFolder?.(f.id);
              }}
            >
              {f.emoji ? `${f.emoji} ` : ""}{f.name}
            </FilterChip>
          ))}
          {onOpenFolders && (
            <button
              onClick={onOpenFolders}
              aria-label="Manage folders"
              className="px-3 h-[34px] rounded-full bg-white/[0.04] border border-dashed border-white/15 text-white/40 hover:text-ink-primary text-xs font-medium whitespace-nowrap active:scale-[0.98] transition-all flex-shrink-0"
            >
              + Folder
            </button>
          )}
        </div>
      </div>

      {/* Scrollable tiles */}
      <div ref={listScrollRef} onScroll={handleListScroll} className="flex-1 min-h-0 overflow-y-auto overscroll-contain pb-28">
        {loading ? (
          <CardSkeletons count={6} />
        ) : view === "contacts" ? (
          filteredUsers.length === 0 ? (
            emptyForView()
          ) : (
            <div className="px-4 pt-1 space-y-2">
              <p className="px-1 text-micro text-white/30 font-medium tracking-[0.14em] uppercase">
                People · {filteredUsers.length}
              </p>
              {filteredUsers.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center gap-3 p-3 rounded-[20px] bg-white/[0.03] border border-white/[0.05] hover:bg-white/[0.05] transition-colors"
                >
                  <button
                    onClick={() => { if (!openStatusFor(u.id)) onSelectUser(u); }}
                    aria-label={unviewedUserIds.has(u.id) ? `View ${u.username}'s status` : `Chat with ${u.username}`}
                    className="flex-shrink-0 cursor-pointer rounded-full flopram-focus"
                  >
                    <FlopramAvatar
                      username={u.username}
                      src={resolveMediaUrl(u.avatar) || undefined}
                      size="md"
                      ring={unviewedUserIds.has(u.id)}
                      online={u.online}
                    />
                  </button>
                  <button onClick={() => onSelectUser(u)} className="flex-1 min-w-0 text-left">
                    <p className="text-[15px] font-medium text-ink-primary flex items-center gap-1.5">
                      @{u.username}
                      {(u as any)?.isVerified && <VerifiedBadge size={13} />}
                    </p>
                    <p className={`text-xs ${u.online ? "text-sky-300" : "text-white/40"}`}>
                      {u.online ? "Online" : formatLastSeen(u.lastSeen) || "Away"}
                    </p>
                  </button>
                  <Tooltip content="View profile" side="left">
                    <button
                      onClick={(e) => { e.stopPropagation(); setProfileUser(u); }}
                      aria-label="View profile"
                      className="w-10 h-10 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/40 hover:text-ink-primary hover:bg-white/10 active:scale-95 transition-all flex-shrink-0"
                    >
                      <UserIcon className="w-4 h-4" />
                    </button>
                  </Tooltip>
                </div>
              ))}
            </div>
          )
        ) : (
          <>
            {view === "all" && !isSearching && broadcastLists.map((bl: any) => (
              <div key={bl.id} className="px-4 pt-2">
                <div className="flex items-center gap-3 p-3 rounded-[20px] bg-amber-500/[0.06] border border-amber-500/10">
                  <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-white flex-shrink-0">
                    <Megaphone className="w-5 h-5" />
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-ink-primary truncate">{bl.name}</p>
                    <p className="text-xs text-white/40">{bl.members?.length || 0} recipients · Broadcast</p>
                  </div>
                </div>
              </div>
            ))}

            {sortedChats.length === 0 ? (
              emptyForView()
            ) : isSearching ? (
              <div className="pt-3">
                <SectionLabel>Conversations · {sortedChats.length}</SectionLabel>
                {sortedChats.map(renderTile)}
              </div>
            ) : (
              <>
                {activeNow.length > 0 && (
                  <div>
                    <SectionLabel>Active now</SectionLabel>
                    {activeNow.map(renderTile)}
                  </div>
                )}
                {recent.length > 0 && (
                  <div>
                    <SectionLabel>Recent</SectionLabel>
                    {recent.map(renderTile)}
                  </div>
                )}
                {earlier.length > 0 && (
                  <div>
                    <SectionLabel>Earlier</SectionLabel>
                    {earlier.map(renderTile)}
                  </div>
                )}
              </>
            )}

            {isSearching && filteredUsers.length > 0 && (
              <div className="pt-4">
                <SectionLabel>People · {filteredUsers.length}</SectionLabel>
                {filteredUsers.slice(0, 5).map((u) => (
                  <div key={u.id} className="px-4 py-[3px]">
                    <button
                      onClick={() => onSelectUser(u)}
                      className="w-full flex items-center gap-3 p-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.05] hover:bg-white/[0.05] active:scale-[0.99] transition-all text-left"
                    >
                      <FlopramAvatar username={u.username} src={resolveMediaUrl(u.avatar) || undefined} size="sm" showStatus={false} />
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-medium text-ink-primary truncate">@{u.username}</span>
                        <span className={`block text-[11px] ${u.online ? "text-sky-300" : "text-white/35"}`}>
                          {u.online ? "Online" : "Start a conversation"}
                        </span>
                      </span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Secondary compose actions stay available without a second floating New button. */}
      {showComposeMenu && (
        <button
          aria-label="Close more chat actions"
          onClick={() => setShowComposeMenu(false)}
          className="absolute inset-0 z-10 cursor-default"
        />
      )}
      {showComposeMenu && (
        <div className="absolute top-[68px] md:top-[148px] right-3 md:right-4 z-20 w-56 rounded-3xl border border-white/10 bg-[#060b16]/95 backdrop-blur-2xl shadow-[0_24px_60px_-16px_rgba(0,0,0,0.85)] p-1.5 animate-pop-in" role="menu" aria-label="More chat actions">
          {onOpenSaved && (
            <button
              role="menuitem"
              onClick={() => { setShowComposeMenu(false); onOpenSaved(); }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl hover:bg-white/[0.06] active:scale-[0.99] transition-all text-left"
            >
              <span className="w-9 h-9 rounded-2xl bg-sky-500/15 border border-sky-300/15 flex items-center justify-center flex-shrink-0">
                <Lock className="w-4 h-4 text-sky-200" />
              </span>
              <span>
                <span className="block text-sm font-medium text-ink-primary">Private Vault</span>
                <span className="block text-[11px] text-white/40">Saved messages</span>
              </span>
            </button>
          )}
          <button
            role="menuitem"
            onClick={() => { setShowComposeMenu(false); onNewChat(); }}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl hover:bg-white/[0.06] active:scale-[0.99] transition-all text-left"
          >
            <span className="w-9 h-9 rounded-2xl bg-gradient-to-br from-[#2f7bff] to-[#0ea5e9] flex items-center justify-center flex-shrink-0">
              <MessageSquarePlus className="w-4 h-4 text-white" />
            </span>
            <span>
              <span className="block text-sm font-medium text-ink-primary">New conversation</span>
              <span className="block text-[11px] text-white/40">Chat or group</span>
            </span>
          </button>
          {onNewBroadcast && (
            <button
              role="menuitem"
              onClick={() => { setShowComposeMenu(false); onNewBroadcast(); }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl hover:bg-white/[0.06] active:scale-[0.99] transition-all text-left"
            >
              <span className="w-9 h-9 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center flex-shrink-0">
                <Megaphone className="w-4 h-4 text-white" />
              </span>
              <span>
                <span className="block text-sm font-medium text-ink-primary">Broadcast</span>
                <span className="block text-[11px] text-white/40">One message, many people</span>
              </span>
            </button>
          )}
          <button
            role="menuitem"
            onClick={() => {
              setShowComposeMenu(false);
              if (onOpenGhost) onOpenGhost("", "");
            }}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl hover:bg-white/[0.06] active:scale-[0.99] transition-all text-left"
          >
            <span className="w-9 h-9 rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-700 flex items-center justify-center flex-shrink-0">
              <Ghost className="w-4 h-4 text-white" />
            </span>
            <span>
              <span className="block text-sm font-medium text-ink-primary">Ghost room</span>
              <span className="block text-[11px] text-white/40">Vanishing conversation</span>
            </span>
          </button>
        </div>
      )}
      {statusQueue && (
        <StatusViewer
          groups={statusQueue.groups}
          startGroupIndex={statusQueue.start}
          startIndex={0}
          onClose={() => { setStatusQueue(null); onStatusesViewed?.(); }}
          onViewed={() => { onStatusesViewed?.(); }}
          currentUserId={user?.id}
          onReplyToStatus={(userId, username, statusId, text, preview) => {
            setStatusQueue(null);
            onStatusesViewed?.();
            onReplyToStatus?.(userId, username, statusId, text, preview);
          }}
        />
      )}
      {profileUser && (() => {
        const dmChat = chats.find((c) => !c.isGroup && c.members.some((m) => m.id === profileUser.id));
        const myMember = dmChat?.members.find((m) => m.id === user?.id);
        return (
          <UserProfileModal
            user={profileUser}
            onClose={() => setProfileUser(null)}
            onMessage={onSelectUser}
            chatId={dmChat?.id ?? null}
            muted={myMember?.isMuted || false}
          />
        );
      })()}
      {sheetChat && onChatAction && (() => {
        const other = !sheetChat.isGroup
          ? sheetChat.members.find((m) => m.id !== user?.id)
          : null;
        const name = sheetChat.name || other?.username || "Chat";
        const avatar = sheetChat.avatar || other?.avatar || null;
        const muted = !!sheetChat.members.find((m) => m.id === user?.id)?.isMuted;
        const archived = (sheetChat as any).myArchived === true;
        return (
          <ChatActionSheet
            chatName={name}
            avatarUrl={avatar}
            muted={muted}
            archived={archived}
            onClose={() => setSheetChat(null)}
            onAction={(action) => {
              const c = sheetChat;
              setSheetChat(null);
              onChatAction(action, c);
            }}
          />
        );
      })()}
    </div>
  );
}
