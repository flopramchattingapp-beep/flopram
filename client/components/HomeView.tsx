"use client";

import { useMemo } from "react";
import {
  Plus,
  Sparkles,
  Phone,
  Bookmark,
  Compass,
  CircleDot,
  PanelsTopLeft,
  MessageSquare,
  Radio,
  ArrowRight,
} from "lucide-react";
import type { Chat, StatusGroup, Call, User } from "@/lib/types";
import FlopramAvatar from "@/components/ui/FlopramAvatar";
import { resolveMediaUrl } from "@/lib/media";

interface HomeViewProps {
  user: User | null;
  chats: Chat[];
  /** Unviewed status groups power the smart display + updates rail. */
  statusGroups?: StatusGroup[];
  /** Recent call history; missed incoming calls surface in the smart display. */
  recentCalls?: Call[];
  onSelectChat: (chat: any) => void;
  onNewChat: () => void;
  onOpenAssistant: () => void;
  onOpenCalls: () => void;
  onOpenSaved: () => void;
  onOpenChannels: () => void;
  onOpenUpdates: () => void;
  /** When provided, the Discover card opens business discovery. */
  onOpenDiscover?: () => void;
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Good night";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

function chatTitle(chat: Chat, userId?: string | null): string {
  if (chat.name) return chat.name;
  const other = (chat.members || []).find((m) => m.id !== userId);
  return other?.username || "Chat";
}

function chatAvatar(chat: Chat, userId?: string | null): string | null {
  if (chat.avatar) return chat.avatar;
  const other = (chat.members || []).find((m) => m.id !== userId);
  return other?.avatar || null;
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-caption font-semibold tracking-[0.14em] uppercase text-white/40">
      {children}
    </h2>
  );
}

/**
 * Home - the Flopram command center, phone first.
 *
 * A "smart display" card summarizes what needs attention right now (unread
 * messages, unseen status updates, active conversations), followed by a
 * status rail, one-tap actions and the conversations worth continuing.
 * Only real data is shown; unavailable features are omitted rather than
 * rendered as placeholders.
 */
export default function HomeView({
  user,
  chats,
  statusGroups = [],
  recentCalls = [],
  onSelectChat,
  onNewChat,
  onOpenAssistant,
  onOpenCalls,
  onOpenSaved,
  onOpenChannels,
  onOpenUpdates,
  onOpenDiscover,
}: HomeViewProps) {
  const firstName = (user?.username || "there").split(" ")[0];
  const totalUnread = useMemo(
    () => chats.reduce((n, c) => n + (c.unreadCount || 0), 0),
    [chats]
  );
  const continueChats = useMemo(() => {
    const ts = (c: Chat) =>
      c.lastMessage?.createdAt ? Date.parse(c.lastMessage.createdAt) : Date.parse(c.createdAt);
    return [...chats]
      .sort((a, b) => (b.unreadCount || 0) - (a.unreadCount || 0) || ts(b) - ts(a))
      .slice(0, 4);
  }, [chats]);

  const myStatus = useMemo(
    () => statusGroups.find((g) => g.userId === user?.id),
    [statusGroups, user?.id]
  );
  const otherStatusGroups = useMemo(
    () => statusGroups.filter((g) => g.userId !== user?.id),
    [statusGroups, user?.id]
  );
  const unseenUpdates = useMemo(
    () => otherStatusGroups.filter((g) => !g.allViewed).length,
    [otherStatusGroups]
  );
  const activeChats = useMemo(
    () => chats.filter((c) => !!c.lastMessage).length,
    [chats]
  );
  const statusRail = useMemo(
    () => otherStatusGroups.slice(0, 8),
    [otherStatusGroups]
  );
  const missedCalls = useMemo(
    () =>
      recentCalls.filter(
        (call) => call.status === "missed" && call.calleeId === user?.id
      ).length,
    [recentCalls, user?.id]
  );

  const dateLine = new Date().toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  const quickActions = [
    { id: "new", label: "New chat", Icon: Plus, onClick: onNewChat },
    { id: "assistant", label: "Assistant", Icon: Sparkles, onClick: onOpenAssistant },
    { id: "calls", label: "Calls", Icon: Phone, onClick: onOpenCalls },
    { id: "saved", label: "Saved", Icon: Bookmark, onClick: onOpenSaved },
  ];

  const headline =
    unseenUpdates > 0
      ? `${unseenUpdates} new status update${unseenUpdates === 1 ? "" : "s"}`
      : totalUnread > 0
      ? `${totalUnread} unread message${totalUnread === 1 ? "" : "s"}`
      : "You're all caught up";

  return (
    <div className="h-full min-h-0 overflow-y-auto">
      <div className="max-w-lg mx-auto w-full flex flex-col gap-6 px-5 pt-2 pb-32">
        {/* Identity header */}
        <div>
          <p className="text-micro text-white/35 font-medium tracking-[0.18em] uppercase leading-none mb-1.5">
            Flopram
          </p>
          <h1 className="text-[26px] font-bold tracking-tight text-ink-primary leading-tight">
            {greeting()}, {firstName}
          </h1>
          <p className="text-body-sm text-white/45 mt-1">
            {dateLine}
            {totalUnread > 0 && ` · ${totalUnread} new message${totalUnread === 1 ? "" : "s"}`}
          </p>
        </div>

        {/* Smart display: the state of your day in one card */}
        <section
          aria-label="Smart display"
          className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-brand-500/25 via-surface to-accent-cyan/15 p-4"
        >
          <div className="absolute -right-8 -top-10 w-32 h-32 rounded-full bg-brand-500/15 blur-2xl pointer-events-none" />
          <div className="relative">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-micro font-semibold tracking-[0.18em] uppercase text-white/45">
                  Smart display
                </p>
                <p className="text-[18px] font-semibold text-ink-primary leading-snug mt-1">
                  {headline}
                </p>
                <p className="text-body-sm text-white/50 mt-1">
                  {activeChats} active conversation{activeChats === 1 ? "" : "s"} ·{" "}
                  {myStatus?.statuses.length || 0} status post
                  {(myStatus?.statuses.length || 0) === 1 ? "" : "s"}
                </p>
              </div>
              <span className="w-11 h-11 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center flex-shrink-0">
                <Sparkles className="w-5 h-5 text-white" />
              </span>
            </div>

            <div className="mt-4 grid grid-cols-3 overflow-hidden rounded-2xl border border-white/10 bg-black/25">
              <button
                type="button"
                onClick={onOpenUpdates}
                aria-label="View updates"
                className="flex flex-col items-center gap-0.5 py-3 active:bg-white/[0.06] transition-colors"
              >
                <MessageSquare className="w-4 h-4 text-ink-tertiary" />
                <span className="text-[17px] font-bold text-ink-primary tabular-nums leading-tight">
                  {totalUnread > 99 ? "99+" : totalUnread}
                </span>
                <span className="text-[10px] font-medium uppercase tracking-wider text-white/40">
                  Unread
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenUpdates}
                aria-label="View status updates"
                className="flex flex-col items-center gap-0.5 py-3 border-x border-white/10 active:bg-white/[0.06] transition-colors"
              >
                <Radio className="w-4 h-4 text-ink-tertiary" />
                <span className="text-[17px] font-bold text-ink-primary tabular-nums leading-tight">
                  {unseenUpdates > 99 ? "99+" : unseenUpdates}
                </span>
                <span className="text-[10px] font-medium uppercase tracking-wider text-white/40">
                  Updates
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenCalls}
                aria-label="Open call history"
                className="flex flex-col items-center gap-0.5 py-3 active:bg-white/[0.06] transition-colors"
              >
                <Phone className="w-4 h-4 text-ink-tertiary" />
                <span className="text-[17px] font-bold text-ink-primary tabular-nums leading-tight">
                  {missedCalls > 0 ? (missedCalls > 99 ? "99+" : missedCalls) : "Calls"}
                </span>
                <span className="text-[10px] font-medium uppercase tracking-wider text-white/40">
                  {missedCalls > 0 ? "Missed" : "History"}
                </span>
              </button>
            </div>
          </div>
        </section>

        {/* Status rail */}
        <section aria-label="Status updates" className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <SectionTitle>Updates</SectionTitle>
            <button
              type="button"
              onClick={onOpenUpdates}
              aria-label="See all status updates"
              className="flex items-center gap-1 text-[12px] font-medium text-white/50 active:text-white transition-colors"
            >
              See all <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-1 -mx-1 px-1 no-scrollbar">
            <button
              type="button"
              onClick={onOpenUpdates}
              aria-label="Add or view your status"
              className="flex flex-col items-center gap-1.5 w-[64px] flex-shrink-0"
            >
              <span className="relative">
                <span className={`w-14 h-14 rounded-full p-[2px] flex items-center justify-center ${myStatus?.statuses.length ? "bg-gradient-to-br from-emerald-400 via-green-500 to-teal-600" : "bg-white/10"}`}>
                  <span className="w-full h-full rounded-full bg-[#050508] p-[2px] block">
                    <FlopramAvatar
                      username={user?.username || "You"}
                      src={user?.avatar || null}
                      size="md"
                      showStatus={false}
                    />
                  </span>
                </span>
                <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-white text-black border-2 border-[#050508] flex items-center justify-center shadow-sm">
                  <Plus className="w-3 h-3" />
                </span>
              </span>
              <span className="text-[11px] font-medium text-white/60 truncate max-w-full">
                My status
              </span>
            </button>

            {statusRail.map((group) => (
              <button
                key={group.userId}
                type="button"
                onClick={onOpenUpdates}
                aria-label={`View ${group.user.username}'s status`}
                className="flex flex-col items-center gap-1.5 w-[64px] flex-shrink-0"
              >
                <span className={`w-14 h-14 rounded-full p-[2px] flex items-center justify-center ${group.allViewed ? "bg-white/10" : "bg-gradient-to-br from-emerald-400 via-green-500 to-teal-600"}`}>
                  <span className="w-full h-full rounded-full bg-[#050508] p-[2px] block overflow-hidden">
                    {group.user.avatar ? (
                      <img
                        src={resolveMediaUrl(group.user.avatar)}
                        alt=""
                        className="w-full h-full object-cover rounded-full"
                      />
                    ) : (
                      <span className="w-full h-full rounded-full bg-white/[0.08] flex items-center justify-center text-sm font-bold text-white">
                        {group.user.username.charAt(0).toUpperCase()}
                      </span>
                    )}
                  </span>
                </span>
                <span className="text-[11px] font-medium text-white/60 truncate max-w-full">
                  {group.user.username}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* One-tap actions */}
        <div className="grid grid-cols-4 gap-2.5">
          {quickActions.map(({ id, label, Icon, onClick }) => (
            <button
              key={id}
              onClick={onClick}
              aria-label={label}
              className="flex flex-col items-center gap-2 py-3.5 px-1 rounded-2xl bg-surface border border-line-subtle active:scale-95 transition-transform min-h-[76px] justify-center"
            >
              <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-brand-500/25 to-accent-cyan/20 border border-white/10 flex items-center justify-center">
                <Icon className="w-5 h-5 text-white" />
              </span>
              <span className="text-[11px] font-medium text-ink-secondary leading-none">{label}</span>
            </button>
          ))}
        </div>

        {/* Continue */}
        <section aria-label="Continue conversations" className="flex flex-col gap-2.5">
          <SectionTitle>Continue</SectionTitle>
          {continueChats.length === 0 ? (
            <button
              onClick={onNewChat}
              className="rounded-2xl bg-surface border border-line-subtle px-4 py-5 text-left active:scale-[0.99] transition-transform"
            >
              <p className="text-body font-semibold text-ink-primary">No conversations yet</p>
              <p className="text-body-sm text-white/45 mt-0.5">Start your first chat to get going.</p>
            </button>
          ) : (
            <div className="rounded-2xl bg-surface border border-line-subtle overflow-hidden">
              {continueChats.map((chat, i) => (
                <button
                  key={chat.id}
                  onClick={() => onSelectChat(chat)}
                  aria-label={`Open conversation with ${chatTitle(chat, user?.id)}`}
                  className={`w-full flex items-center gap-3 px-4 py-3 text-left active:bg-white/[0.05] transition-colors ${
                    i > 0 ? "border-t border-white/[0.05]" : ""
                  }`}
                >
                  <FlopramAvatar
                    username={chatTitle(chat, user?.id)}
                    src={chatAvatar(chat, user?.id)}
                    size="md"
                    showStatus={false}
                  />
                  <span className="flex-1 min-w-0">
                    <span className="block text-body font-semibold text-ink-primary truncate">
                      {chatTitle(chat, user?.id)}
                    </span>
                    <span className="block text-body-sm text-white/45 truncate">
                      {chat.lastMessage?.text || "No messages yet"}
                    </span>
                  </span>
                  {(chat.unreadCount || 0) > 0 && (
                    <span className="flex-shrink-0 min-w-[22px] h-[22px] px-1.5 rounded-full bg-brand-500 text-white text-[11px] font-bold flex items-center justify-center">
                      {chat.unreadCount > 99 ? "99+" : chat.unreadCount}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </section>

        <section aria-label="Explore Flopram" className="flex flex-col gap-2.5">
          <SectionTitle>Explore Flopram</SectionTitle>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              onClick={onOpenChannels}
              aria-label="Open channels"
              className="rounded-2xl bg-surface border border-line-subtle px-4 py-4 text-left active:scale-[0.99] transition-transform"
            >
              <PanelsTopLeft className="w-5 h-5 text-ink-tertiary" />
              <p className="text-body font-semibold text-ink-primary mt-2">Channels</p>
              <p className="text-body-sm text-ink-tertiary mt-0.5 leading-snug">
                Follow creators and discover posts.
              </p>
            </button>
            <button
              onClick={onOpenUpdates}
              aria-label="Open updates"
              className="rounded-2xl bg-surface border border-line-subtle px-4 py-4 text-left active:scale-[0.99] transition-transform"
            >
              <CircleDot className="w-5 h-5 text-ink-tertiary" />
              <p className="text-body font-semibold text-ink-primary mt-2">Updates</p>
              <p className="text-body-sm text-ink-tertiary mt-0.5 leading-snug">
                See recent status updates.
              </p>
            </button>
            {onOpenDiscover && (
              <button
                onClick={onOpenDiscover}
                aria-label="Discover businesses"
                className="rounded-2xl bg-surface border border-line-subtle px-4 py-4 text-left active:scale-[0.99] transition-transform col-span-2"
              >
                <Compass className="w-5 h-5 text-ink-tertiary" />
                <p className="text-body font-semibold text-ink-primary mt-2">Discover</p>
                <p className="text-body-sm text-ink-tertiary mt-0.5 leading-snug">
                  Find businesses, products and services.
                </p>
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
