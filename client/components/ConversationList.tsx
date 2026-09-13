"use client";

import { useState, useRef } from "react";
import {
  Megaphone,
  Plus,
  ChevronRight,
  MessageCircle,
  Pin,
  VolumeX,
  Clock,
  Users,
  Lock,
  Archive,
  Search,
  User as UserIcon,
  Vault,
} from "lucide-react";
// NOTE: Ghost entry point renders via GhostModeButton (own chrome).
import { Chat, User, StatusGroup } from "@/lib/types";
import { resolveMediaUrl } from "@/lib/media";
import { useAuth } from "@/hooks/useAuth";
import ChatActionSheet, { ChatListAction } from "./mobile/ChatActionSheet";
import VerifiedBadge from "./VerifiedBadge";
import UserProfileModal from "./UserProfileModal";
import StatusViewer from "./StatusViewer";
import GhostModeButton from "./GhostModeButton";
import Tooltip from "./ui/Tooltip";
import Logo from "./Logo";
import SearchField from "./ui/SearchField";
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
    <div className="flex flex-col items-center justify-center px-8 py-14 text-center animate-fade-in">
      <span className="w-20 h-20 rounded-full glass flex items-center justify-center mb-4 shadow-card">
        {icon}
      </span>
      <p className="text-h4 text-white">{title}</p>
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
          className="rounded-3xl bg-white/[0.03] border border-white/[0.05] p-3.5 flex items-center gap-3"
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
  const longPressTimer = useRef<NodeJS.Timeout | null>(null);
  const longPressFired = useRef(false);
  const touchOrigin = useRef<{ x: number; y: number } | null>(null);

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

  // Date sections give the list hierarchy so rows never read identically.
  const grouped = !isSearching
    ? (["New", "Today", "Yesterday", "Earlier"] as const)
        .map((bucket) => ({
          bucket,
          items: sortedChats.filter((c) => dayBucketLabel(c.lastMessage?.createdAt) === bucket),
        }))
        .filter((g) => g.items.length > 0)
    : [{ bucket: "Results" as const, items: sortedChats }];

  const filteredUsers = users.filter((u) => !q || u.username.toLowerCase().includes(q));
  const unreadChats = chats.filter((chat) => (chat.unreadCount || 0) > 0 && !(chat as any).myArchived);
  const groupChats = chats.filter((chat) => chat.isGroup && !(chat as any).myArchived);
  const archivedChats = chats.filter((c) => (c as any).myArchived === true);

  const getChatName = (chat: Chat) => {
    if (chat.name) return chat.name;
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

  const formatTime = (dateStr: string) => {
    const d = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - d.getTime();
    if (diff < 86400000) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return d.toLocaleDateString();
  };
  const formatLastMessage = (chat: Chat) => {
    if (!chat.lastMessage) return chat.isGroup ? "Group chat" : "No messages yet";
    const msg = chat.lastMessage;
    if (msg.deletedForEveryone) return "This message was deleted";
    const typeLabel = msg.type === "image" ? "Photo" : msg.type === "video" ? "Video" : msg.type === "audio" ? "Voice note" : msg.type === "file" ? "Document" : msg.type === "poll" ? "Poll" : msg.type === "location" ? "Location" : msg.type === "contact" ? "Contact" : "Message";
    if (chat.isGroup && msg.sender?.id !== user?.id) {
      const prefix = msg.text ? `${msg.text}` : typeLabel;
      return `${msg.sender?.username?.split(" ")[0] || "Someone"}: ${prefix}`;
    }
    if (msg.text) return msg.text;
    return typeLabel;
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

  const chips: { id: View; label: string; count: number | null }[] = [
    { id: "all", label: "All", count: null },
    { id: "unread", label: "Unread", count: unreadChats.length || null },
    { id: "groups", label: "Groups", count: groupChats.length || null },
    { id: "archived", label: "Archived", count: archivedChats.length || null },
    { id: "contacts", label: "Contacts", count: null },
  ];

  const renderChatCard = (chat: Chat) => {
    const typing = typingUsers[chat.id];
    const muted = isMuted(chat);
    const hasUnread = (chat.unreadCount || 0) > 0;
    const hasPinned = !!chat.pinnedMessageId;
    const hasDisappearing = !!chat.disappearingMessagesDuration && chat.disappearingMessagesDuration > 0;
    const isActive = activeChat?.id === chat.id;
    const otherUser = !chat.isGroup ? chat.members.find((m) => m.id !== user?.id) : null;
    const hasRing = !!((otherUser && unviewedUserIds.has(otherUser.id)) || groupHasUnviewed(chat));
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
        className="px-4 py-[5px] cursor-pointer select-none"
      >
        <div
          className={`relative flex items-center gap-3.5 p-3.5 rounded-3xl border transition-all active:scale-[0.99] ${
            isActive
              ? "bg-sky-500/[0.08] border-sky-400/25 shadow-glow-soft"
              : hasUnread
                ? "bg-white/[0.05] border-white/[0.08] hover:border-white/[0.12] active:bg-sky-500/[0.10] active:border-sky-400/30 shadow-card"
                : "bg-white/[0.03] border-white/[0.05] hover:bg-white/[0.05] hover:border-white/[0.09] active:bg-sky-500/[0.10] active:border-sky-400/30"
          }`}
        >
          {hasUnread && (
            <span aria-hidden className="absolute left-0 top-4 bottom-4 w-[3px] rounded-full bg-sky-400 shadow-glow-cyan" />
          )}
          <button
            onClick={handleAvatarTap}
            aria-label={hasRing ? `View ${getChatName(chat)} status updates` : `Open chat with ${getChatName(chat)}`}
            className="flex-shrink-0 cursor-pointer rounded-full flopram-focus"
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
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5">
              {hasPinned && <Pin className="w-3 h-3 flex-shrink-0 text-sky-300/60" />}
              <span className={`text-[15px] truncate ${hasUnread ? "font-semibold text-white" : "font-medium text-white/85"}`}>
                {getChatName(chat)}
              </span>
              {isChatVerified(chat) && <VerifiedBadge size={13} />}
              {muted && <VolumeX className="w-3 h-3 flex-shrink-0 text-white/25" />}
              {chat.lastMessage && (
                <span className={`text-[11px] ml-auto flex-shrink-0 tabular-nums ${hasUnread ? "text-sky-300" : "text-white/30"}`}>
                  {formatTime(chat.lastMessage.createdAt)}
                </span>
              )}
            </div>
            {chat.isGroup && (
              <p className="text-micro text-white/30 mt-0.5 flex items-center gap-1">
                <Users className="w-3 h-3" />
                {chat.members.length} members
                {hasDisappearing && (
                  <>
                    <span aria-hidden>·</span>
                    <Clock className="w-3 h-3" />
                    <span>Disappearing</span>
                  </>
                )}
              </p>
            )}
            <div className="flex items-center gap-2 mt-1">
              <p className={`text-[13px] truncate flex-1 ${hasUnread ? "text-white/75" : "text-white/40"}`}>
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
                  formatLastMessage(chat)
                )}
              </p>
              {hasUnread ? (
                <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-gradient-to-br from-sky-400 to-brand-500 text-[#020409] text-[11px] font-bold flex items-center justify-center flex-shrink-0 shadow-glow-cyan">
                  {chat.unreadCount! > 99 ? "99+" : chat.unreadCount}
                </span>
              ) : (
                hasDisappearing && !chat.isGroup && (
                  <Clock className="w-3.5 h-3.5 text-white/20 flex-shrink-0" />
                )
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
    <div className="relative w-full h-full min-h-0 flex flex-col">
      {/* Command-center header */}
      <div className="flex-shrink-0 px-5 pt-5 pb-3">
        <div className="flex items-center gap-3">
          <Logo variant="icon" size="md" />
          <div className="flex-1 min-w-0">
            <p className="text-micro text-white/35 font-medium tracking-[0.18em] uppercase leading-none">
              Flopram
            </p>
            <h2 className="text-display text-white mt-1">Chats</h2>
          </div>
          {onOpenGhost && <GhostModeButton onOpen={onOpenGhost} />}
          {onOpenChambers && (
            <Tooltip content="Dark Chambers — ultra-private conversations" side="bottom">
              <button
                onClick={onOpenChambers}
                aria-label="Open Dark Chambers"
                className="w-11 h-11 rounded-full bg-violet-500/10 border border-violet-400/25 flex items-center justify-center text-violet-200 hover:bg-violet-500/20 active:scale-95 transition-all flopram-focus flex-shrink-0"
              >
                <Vault className="w-5 h-5" />
              </button>
            </Tooltip>
          )}
          {onNewBroadcast && (
            <Tooltip content="New broadcast" side="bottom">
              <button
                onClick={onNewBroadcast}
                aria-label="New broadcast"
                className="w-11 h-11 rounded-full bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 active:scale-95 transition-all flopram-focus flex-shrink-0"
              >
                <Megaphone className="w-5 h-5" />
              </button>
            </Tooltip>
          )}
        </div>
        <p className="text-body-sm text-white/40 mt-2">Your conversations</p>
        <div className="mt-3">
          <SearchField
            value={search}
            onChange={setSearch}
            placeholder="Search conversations, people, channels..."
            aria-label="Search conversations, people, channels"
          />
        </div>
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Conversation filters">
          {chips.map((f) => (
            <FilterChip
              key={f.id}
              role="tab"
              aria-selected={view === f.id}
              selected={view === f.id}
              dot={f.id === "unread" && unreadChats.length > 0}
              onClick={() => setView(f.id)}
            >
              {f.label}
              {f.count != null && (
                <span className={`min-w-4 h-4 px-1 rounded-full text-[9px] font-bold flex items-center justify-center ${view === f.id ? "bg-black/10" : "bg-white/10 text-white/60"}`}>
                  {f.count}
                </span>
              )}
            </FilterChip>
          ))}
        </div>
        {folders.length > 0 && view !== "contacts" && (
          <div className="mt-2.5 flex gap-2 overflow-x-auto pb-1">
            <FilterChip selected={!activeFolder} onClick={() => onSelectFolder?.(null)}>
              All folders
            </FilterChip>
            {folders.map((f) => (
              <FilterChip key={f.id} selected={activeFolder === f.id} onClick={() => onSelectFolder?.(f.id)}>
                {f.emoji ? `${f.emoji} ` : ""}{f.name}
              </FilterChip>
            ))}
            {onOpenFolders && (
              <button
                onClick={onOpenFolders}
                aria-label="Manage folders"
                className="px-3 h-[34px] rounded-full bg-white/[0.04] border border-dashed border-white/15 text-white/40 hover:text-white text-xs font-medium whitespace-nowrap active:scale-[0.98] transition-all flex-shrink-0"
              >
                + Folder
              </button>
            )}
          </div>
        )}
      </div>

      {/* Scrollable command deck */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pb-24">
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
                  className="flex items-center gap-3 p-3 rounded-3xl bg-white/[0.03] border border-white/[0.05] hover:bg-white/[0.05] transition-colors"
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
                    <p className="text-[15px] font-medium text-white flex items-center gap-1.5">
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
                      className="w-10 h-10 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/40 hover:text-white hover:bg-white/10 active:scale-95 transition-all flex-shrink-0"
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
            {view === "all" && !isSearching && onOpenSaved && (
              <div className="px-4 pt-1 pb-1">
                <button onClick={onOpenSaved} className="w-full text-left group active:scale-[0.99] transition-transform">
                  <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-brand-600/30 via-indigo-600/20 to-accent-violet/25 p-4 flex items-center gap-3.5 shadow-pop">
                    <div className="absolute -top-10 -right-10 w-36 h-36 rounded-full bg-accent-violet/25 blur-3xl pointer-events-none" />
                    <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-300 to-amber-600 flex items-center justify-center flex-shrink-0 shadow-glow-soft">
                      <Lock className="w-5 h-5 text-[#020409]" />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[15px] font-semibold text-white">Private Vault</span>
                      <span className="block text-xs text-white/50 mt-0.5">Saved messages · visible only to you</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-white/30 group-hover:text-white/60 group-hover:translate-x-0.5 transition-all flex-shrink-0" />
                  </div>
                </button>
              </div>
            )}

            {view === "all" && !isSearching && broadcastLists.map((bl: any) => (
              <div key={bl.id} className="px-4 pt-1">
                <div className="flex items-center gap-3 p-3 rounded-3xl bg-amber-500/[0.06] border border-amber-500/10">
                  <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-white flex-shrink-0">
                    <Megaphone className="w-5 h-5" />
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-white truncate">{bl.name}</p>
                    <p className="text-xs text-white/40">{bl.members?.length || 0} recipients · Broadcast</p>
                  </div>
                </div>
              </div>
            ))}

            {sortedChats.length === 0 ? (
              emptyForView()
            ) : (
              grouped.map((g) => (
                <div key={g.bucket} className="pt-3 first:pt-1">
                  {!isSearching && (
                    <p className="px-5 mb-1.5 text-micro text-white/30 font-medium tracking-[0.14em] uppercase">
                      {g.bucket} · {g.items.length}
                    </p>
                  )}
                  {isSearching && (
                    <p className="px-5 mb-1.5 text-micro text-white/30 font-medium tracking-[0.14em] uppercase">
                      Conversations · {g.items.length}
                    </p>
                  )}
                  {g.items.map(renderChatCard)}
                </div>
              ))
            )}

            {isSearching && filteredUsers.length > 0 && (
              <div className="pt-4">
                <p className="px-5 mb-1.5 text-micro text-white/30 font-medium tracking-[0.14em] uppercase">
                  People · {filteredUsers.length}
                </p>
                {filteredUsers.slice(0, 5).map((u) => (
                  <div key={u.id} className="px-4 py-[3px]">
                    <button
                      onClick={() => onSelectUser(u)}
                      className="w-full flex items-center gap-3 p-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.05] hover:bg-white/[0.05] active:scale-[0.99] transition-all text-left"
                    >
                      <FlopramAvatar username={u.username} src={resolveMediaUrl(u.avatar) || undefined} size="sm" showStatus={false} />
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-medium text-white truncate">@{u.username}</span>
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

      {/* Floating compose — unmistakably Flopram */}
      <button
        onClick={onNewChat}
        aria-label="New conversation"
        className="absolute bottom-5 right-5 z-20 w-14 h-14 rounded-full bg-gradient-to-br from-brand-400 via-brand-600 to-accent-violet text-white flex items-center justify-center shadow-glow-violet hover:brightness-110 active:scale-95 transition-all flopram-focus"
      >
        <Plus className="w-7 h-7" strokeWidth={2.4} />
      </button>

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
