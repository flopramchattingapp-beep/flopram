"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Plus,
  Sparkles,
  Phone,
  Bookmark,
  Compass,
  Receipt,
  ChevronRight,
  CircleDot,
} from "lucide-react";
import type { Chat, Community, User } from "@/lib/types";
import { communityApi } from "@/lib/api";
import FlopramAvatar from "@/components/ui/FlopramAvatar";

interface HomeViewProps {
  user: User | null;
  chats: Chat[];
  hasUnviewedStatus: boolean;
  onSelectChat: (chat: any) => void;
  onNewChat: () => void;
  onOpenAssistant: () => void;
  onOpenCalls: () => void;
  onOpenSaved: () => void;
  onOpenSpaces: () => void;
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

function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <h2 className="text-caption font-semibold tracking-[0.14em] uppercase text-white/40">
        {children}
      </h2>
      {action}
    </div>
  );
}

/**
 * Home — the Flopram command center. Calm by design: greeting, one-tap
 * actions, conversations worth continuing, spaces highlights, and
 * clearly-marked architectural placeholders for later phases.
 * Only real data is shown; placeholders are labelled, never faked.
 */
export default function HomeView({
  user,
  chats,
  hasUnviewedStatus,
  onSelectChat,
  onNewChat,
  onOpenAssistant,
  onOpenCalls,
  onOpenSaved,
  onOpenSpaces,
  onOpenDiscover,
}: HomeViewProps) {
  const [communities, setCommunities] = useState<Community[] | null>(null);

  useEffect(() => {
    let live = true;
    communityApi
      .list()
      .then((list: Community[]) => {
        if (live) setCommunities(Array.isArray(list) ? list.slice(0, 3) : []);
      })
      .catch(() => {
        if (live) setCommunities([]);
      });
    return () => {
      live = false;
    };
  }, []);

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

        {/* Spaces highlights */}
        <section aria-label="Spaces highlights" className="flex flex-col gap-2.5">
          <SectionTitle
            action={
              <button
                onClick={onOpenSpaces}
                className="flex items-center gap-1 text-body-sm font-semibold text-sky-300 active:opacity-70 min-h-[32px]"
              >
                View all <ChevronRight className="w-4 h-4" />
              </button>
            }
          >
            Spaces
          </SectionTitle>
          {hasUnviewedStatus && (
            <button
              onClick={onOpenSpaces}
              className="flex items-center gap-3 rounded-2xl bg-surface border border-line-subtle px-4 py-3 text-left active:scale-[0.99] transition-transform"
            >
              <CircleDot className="w-5 h-5 text-emerald-300 flex-shrink-0" />
              <span className="text-body-sm font-medium text-white/80">New updates from people</span>
            </button>
          )}
          {communities !== null && communities.length > 0 && (
            <div className="rounded-2xl bg-surface border border-line-subtle overflow-hidden">
              {communities.map((c, i) => (
                <button
                  key={c.id}
                  onClick={onOpenSpaces}
                  aria-label={`Open ${c.name} in Spaces`}
                  className={`w-full flex items-center gap-3 px-4 py-3 text-left active:bg-white/[0.05] transition-colors ${
                    i > 0 ? "border-t border-white/[0.05]" : ""
                  }`}
                >
                  <FlopramAvatar username={c.name} src={c.avatar} size="md" showStatus={false} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-body font-semibold text-ink-primary truncate">{c.name}</span>
                    <span className="block text-body-sm text-white/45 truncate">
                      {(c._count?.members ?? c.members.length) || 0} members
                      {c.description ? ` · ${c.description}` : ""}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Architectural placeholders for later phases — labelled, inert. */}
        <section aria-label="Planned areas" className="flex flex-col gap-2.5">
          <SectionTitle>On the horizon</SectionTitle>
          <div className="grid grid-cols-2 gap-2.5">
            {onOpenDiscover ? (
              <button
                onClick={onOpenDiscover}
                aria-label="Discover businesses"
                className="rounded-2xl bg-surface border border-line-subtle px-4 py-4 text-left active:scale-[0.99] transition-transform"
              >
                <Compass className="w-5 h-5 text-ink-tertiary" />
                <p className="text-body font-semibold text-ink-primary mt-2">Discover</p>
                <p className="text-body-sm text-ink-tertiary mt-0.5 leading-snug">
                  Find businesses and start a conversation.
                </p>
              </button>
            ) : (
              <div className="rounded-2xl bg-white/[0.02] border border-dashed border-white/10 px-4 py-4">
                <Compass className="w-5 h-5 text-white/35" />
                <p className="text-body font-semibold text-white/70 mt-2">Discover</p>
                <p className="text-body-sm text-white/35 mt-0.5 leading-snug">
                  Businesses, products and services will live here.
                </p>
                <span className="inline-block mt-2 text-micro font-semibold tracking-[0.14em] uppercase text-white/30 border border-white/10 rounded-full px-2 py-0.5">
                  Planned
                </span>
              </div>
            )}
            <div className="rounded-2xl bg-white/[0.02] border border-dashed border-white/10 px-4 py-4">
              <Receipt className="w-5 h-5 text-white/35" />
              <p className="text-body font-semibold text-ink-secondary mt-2">Activity</p>
              <p className="text-body-sm text-white/35 mt-0.5 leading-snug">
                Orders, bookings and transactions will land here.
              </p>
              <span className="inline-block mt-2 text-micro font-semibold tracking-[0.14em] uppercase text-white/30 border border-white/10 rounded-full px-2 py-0.5">
                Planned
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
