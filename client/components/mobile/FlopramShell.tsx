"use client";

import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import {
  MessageCircle,
  UsersRound,
  Phone,
  Sparkles,
  User as UserIcon,
  LayoutGrid,
  PanelsTopLeft,
  CircleDot,
  FolderOpen,
  Ghost,
  Wallet,
  Settings,
  ChevronLeft,
  Plus,
} from "lucide-react";
import type { Chat, User, Channel, StatusGroup, Call } from "@/lib/types";
import { callsApi, channelApi } from "@/lib/api";
import { readCache, writeCache } from "@/lib/offlineCache";
import {
  useCallsBadge,
  useChannelsBadge,
  useOrdersBadge,
  useUpdatesDot,
  markCallsSeen,
  markChannelsSeenFor,
} from "@/lib/badges";
import { popHardwareBackHandler } from "@/lib/hardwareBack";
import {
  DESTINATION_TITLES,
  SECONDARY_TITLES,
  type Destination,
  type SecondaryView,
} from "@/components/nav";
import ConversationList from "@/components/ConversationList";
import type { ChatListAction } from "@/components/mobile/ChatActionSheet";
import FlopramBackground from "@/components/ui/FlopramBackground";
import FloatingDock from "@/components/ui/FloatingDock";
import BottomSheet from "@/components/ui/BottomSheet";
import PageTransition from "@/components/ui/PageTransition";
import Logo from "@/components/Logo";
import GhostModeButton from "@/components/GhostModeButton";
import GlobalSearch from "@/components/GlobalSearch";
import FilesView from "@/components/mobile/FilesView";
import PaymentsView from "@/components/mobile/PaymentsView";
import YouPanel from "@/components/mobile/YouPanel";
import HomeView from "@/components/HomeView";

const StatusPanel = lazy(() => import("@/components/StatusPanel"));
const CallsPanel = lazy(() => import("@/components/CallsPanel"));
const ChannelsPanel = lazy(() => import("@/components/ChannelsPanel"));
const CommunitiesPanel = lazy(() => import("@/components/CommunitiesPanel"));
const SettingsPanel = lazy(() => import("@/components/SettingsPanel"));
const AIPanel = lazy(() => import("@/components/AIPanel"));
const AIChatWindow = lazy(() => import("@/components/AIChatWindow"));
const SavedMessagesPanel = lazy(() => import("@/components/SavedMessagesPanel"));

export type PrimaryTab = Destination;
export type { Destination, SecondaryView };

interface FlopramShellProps {
  user: User | null;
  chats: Chat[];
  users: User[];
  activeChat: Chat | null;
  activeChannel: Channel | null;
  showAIChat: boolean;
  aiInitialMessage?: string;
  showSaved: boolean;
  typingUsers: Record<string, { userId: string; username: string }>;
  statusGroups: StatusGroup[];
  broadcastLists: any[];
  folders: { id: string; name: string; emoji?: string }[];
  activeFolder: string | null;
  callRefreshKey: number;
  onSelectChat: (chat: any) => void;
  onSelectUser: (u: User) => void;
  onNewChat: () => void;
  onNewBroadcast: () => void;
  onOpenSaved: () => void;
  onOpenFolders: () => void;
  /** When provided, Home's Discover card opens business discovery. */
  onOpenDiscover?: () => void;
  /** Opens the customer order history overlay. */
  onOpenOrders: () => void;
  /** Deep-link request into a settings view (e.g. business management). */
  settingsSignal?: { view: "business"; nonce: number } | null;
  /** Opens a DM with any user (used for order follow-ups). */
  onOpenChat: (
    u: { id: string; username: string; avatar: string | null },
    tx?: { kind: "order" | "booking"; id: string } | null
  ) => void;
  onSelectFolder: (id: string | null) => void;
  onChatAction?: (action: ChatListAction, chat: Chat) => void;
  /** Leave the current conversation view (edge-swipe / system back target). */
  onBack?: () => void;
  /** Per-tab contextual actions rendered in the header. Defaults cover Chats. */
  headerActions?: Partial<Record<Destination, ReactNode>>;
  onReplyToStatus: (
    statusUserId: string,
    statusUsername?: string,
    _statusId?: string,
    text?: string,
    preview?: string
  ) => void;
  onStatusesViewed: () => void;
  onOpenGhost: (roomId: string, code: string) => void;
  onOpenChambers?: () => void;
  onAIChatStart: (msg?: string, contextLabel?: string) => void;
  onAIBack: () => void;
  onStartCall?: (targetUserId: string, type: "voice" | "video") => void;
  onSelectChannel: (ch: Channel | null) => void;
  onSavedBack: () => void;
  conversation: ReactNode;
  channelNode: ReactNode | null;
  aiNode: ReactNode | null;
  detailsNode: ReactNode | null;
}

const TITLES: Record<Destination | SecondaryView, string> = {
  ...DESTINATION_TITLES,
  ...SECONDARY_TITLES,
};

const SECONDARY: { id: SecondaryView; label: string; Icon: typeof Phone; hint: string }[] = [
  { id: "calls", label: "Calls", Icon: Phone, hint: "History & callbacks" },
  { id: "assistant", label: "Assistant", Icon: Sparkles, hint: "Ask Flopram AI" },
  { id: "files", label: "Files", Icon: FolderOpen, hint: "Everything shared" },
  { id: "payments", label: "Payments", Icon: Wallet, hint: "Balance & activity" },
  { id: "settings", label: "Settings", Icon: Settings, hint: "Privacy & devices" },
];

function YouDockAvatar({
  avatar,
  username,
  className,
}: {
  avatar?: string | null;
  username?: string | null;
  className?: string;
}) {
  if (avatar) {
    return <img src={avatar} alt="" className={`rounded-full object-cover ${className || "w-6 h-6"}`} />;
  }
  return <UserIcon className={className || "w-6 h-6"} />;
}

function PanelFallback() {
  return (
    <div className="flex-1 min-h-0 flex items-center justify-center">
      <div className="w-8 h-8 rounded-full border-2 border-white/10 border-t-sky-400 animate-spin" />
    </div>
  );
}

function HeaderActionButton({
  onClick,
  label,
  children,
}: {
  onClick: () => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className="w-11 h-11 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/70 hover:text-ink-primary hover:bg-white/10 active:scale-95 transition-all flex-shrink-0"
    >
      {children}
    </button>
  );
}

/**
 * The Flopram phone shell: atmospheric background, branded header with
 * contextual actions, four permanent destinations on a floating glass
 * dock, secondary + contextual views behind navigation. Every phone page
 * inherits this chrome — tab content is the only thing that changes.
 */
export default function FlopramShell(props: FlopramShellProps) {
  const {
    user,
    chats,
    users,
    activeChat,
    activeChannel,
    showAIChat,
    showSaved,
    typingUsers,
    statusGroups,
    broadcastLists,
    folders,
    activeFolder,
    callRefreshKey,
    conversation,
    channelNode,
    aiNode,
    detailsNode,
    headerActions,
  } = props;

  const [tab, setTab] = useState<Destination>("home");
  const [secondary, setSecondary] = useState<SecondaryView | null>(null);
  const [gridOpen, setGridOpen] = useState(false);
  const [statusViewerOpen, setStatusViewerOpen] = useState(false);
  // Edge-swipe-to-back: drag offset while the finger is down.
  const [edgeDx, setEdgeDx] = useState(0);
  const edgeStart = useRef<{ x: number; y: number } | null>(null);
  const [recentCalls, setRecentCalls] = useState<Call[]>([]);
  // Lightweight channels list for the dock badge: the server returns
  // `_count.messages` per channel, which is a REAL source for "new posts"
  // (compared against locally-remembered counts in lib/badges.ts).
  const [channelsList, setChannelsList] = useState<any[]>([]);
  const hardwareBackAction = useRef<() => void>(() => {});

  useEffect(() => {
    let cancelled = false;
    channelApi
      .my()
      .then((data: any) => {
        if (!cancelled) setChannelsList(Array.isArray(data) ? data : []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [callRefreshKey, props.user?.id]);

  // Opening the Calls tab means the user has seen the history.
  useEffect(() => {
    if (secondary === "calls" && props.user?.id) {
      markCallsSeen(props.user.id, recentCalls.map((c: any) => c.id).filter(Boolean));
    }
  }, [secondary, recentCalls, props.user?.id]);

  useEffect(() => {
    let cancelled = false;
    // Offline-first: paint last-known call history immediately, then refresh
    // over the network; cache the fresh result for the next offline launch.
    const cached = readCache<Call[]>(props.user?.id, "calls");
    if (cached && recentCalls.length === 0) setRecentCalls(cached);
    void callsApi
      .list()
      .then((data: any) => {
        if (!cancelled) {
          const list = Array.isArray(data) ? data : [];
          setRecentCalls(list);
          writeCache(props.user?.id, "calls", list);
        }
      })
      .catch(() => {
        if (!cancelled) {
          const fallback = readCache<Call[]>(props.user?.id, "calls");
          if (fallback) setRecentCalls(fallback);
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callRefreshKey]);

  const inConversation = !!(activeChat || activeChannel || showAIChat);
  const totalUnread = chats.reduce((n, c) => n + (c.unreadCount || 0), 0);
  const hasUnviewedStatus = statusGroups.some((g) => !g.allViewed);

  // Dock badges — every one backed by real data (see lib/badges.ts):
  // missed calls, channels with new posts, unseen order/payment events,
  // and an update-available dot on the You tab.
  const callsBadge = useCallsBadge(props.user?.id || "", recentCalls);
  const channelsBadge = useChannelsBadge(props.user?.id || "", channelsList);
  const ordersBadge = useOrdersBadge(props.user?.id || "");
  const updatesDot = useUpdatesDot(props.user?.id || "");
  const youBadge = ordersBadge > 0 ? (ordersBadge > 9 ? "9+" : `${ordersBadge}`) : null;

  const goTab = (t: Destination) => {
    setTab(t);
    setSecondary(null);
    setGridOpen(false);
    // Opening Channels = seeing the list: sync remembered counts.
    if (t === "channels" && props.user?.id) {
      markChannelsSeenFor(props.user.id, channelsList);
    }
  };

  const openSecondary = (v: SecondaryView) => {
    setSecondary(v);
    setGridOpen(false);
  };

  hardwareBackAction.current = () => {
    if (gridOpen) { setGridOpen(false); return; }
    if (statusViewerOpen) { setStatusViewerOpen(false); return; }
    if (secondary) { setSecondary(null); return; }
    if (showSaved) { props.onSavedBack(); return; }
    if (activeChat || activeChannel || showAIChat) { props.onBack?.(); return; }
    if (tab !== "home") { goTab("home"); return; }
    // Home is the root screen; keep it open instead of exiting Flopram.
  };

  // Owner deep-link (Manage from your own public profile): open settings
  // once per signal. Manual tab/secondary navigation always wins after.
  const lastSignal = useRef(0);
  useEffect(() => {
    const nonce = props.settingsSignal?.nonce ?? 0;
    if (props.settingsSignal && nonce !== lastSignal.current) {
      lastSignal.current = nonce;
      setSecondary("settings");
      setGridOpen(false);
    }
  }, [props.settingsSignal]);

  const openSavedFromAnywhere = () => {
    setTab("chats");
    setSecondary(null);
    props.onOpenSaved();
  };

  // Native Android back: dismiss the topmost sheet/panel first (LIFO),
  // exit only when nothing temporary is open. Web/PWA never registers —
  // system back there stays untouched. Listener is shell-singleton.
  useEffect(() => {
    let handle: { remove: () => void } | null = null;
    let cancelled = false;
    (async () => {
      try {
        const w = window as any;
        const isNative = !!w?.Capacitor?.isNativePlatform?.();
        if (!isNative) return;
        const { App } = await import("@capacitor/app");
        if (cancelled) return;
        handle = await App.addListener("backButton", () => {
          // Navigate back through the active view stack. Never terminate the
          // app just because the user pressed Back on a top-level page.
          if (!popHardwareBackHandler()) hardwareBackAction.current();
        });
      } catch {
        /* non-native shell: no hardware back to handle */
      }
    })();
    return () => {
      cancelled = true;
      handle?.remove();
    };
  }, []);

  // ---- Full-screen conversation (slide-in, no chrome: back is the
  // left-edge swipe / Android system back) ----
  // The inner absolute wrapper gives children a DEFINITE height: percent
  // heights inside indefinite flex columns resolve to auto on some
  // WebViews, growing the chat unbounded and pushing the composer below
  // the fold where body overflow:hidden makes it unreachable.
  if (inConversation) {
    return (
      <FlopramBackground variant="subtle" noise={false} vignette={false} fill>
        <div
          className="flex-1 min-h-0 min-w-0 relative flex flex-col overflow-hidden animate-slide-in-right"
          style={edgeDx > 0 ? { transform: `translateX(${edgeDx}px)` } : undefined}
          onTouchStart={(e) => {
            // Edge-only, and never from a message bubble, so swipe-to-reply
            // (also rightward) can never trigger a back navigation.
            const target = e.target as HTMLElement | null;
            if (target?.closest?.("[data-message-id]")) {
              edgeStart.current = null;
              return;
            }
            const t = e.touches[0];
            edgeStart.current = t.clientX < 28 ? { x: t.clientX, y: t.clientY } : null;
            if (edgeStart.current) setEdgeDx(0);
          }}
          onTouchMove={(e) => {
            const s = edgeStart.current;
            if (!s) return;
            const t = e.touches[0];
            const dx = t.clientX - s.x;
            const dy = t.clientY - s.y;
            if (dx < 0 || Math.abs(dy) > Math.abs(dx) * 0.7) {
              edgeStart.current = null;
              setEdgeDx(0);
              return;
            }
            setEdgeDx(Math.min(dx, 120));
          }}
          onTouchEnd={() => {
            if (edgeDx > 90) props.onBack?.();
            edgeStart.current = null;
            setEdgeDx(0);
          }}
          onTouchCancel={() => {
            edgeStart.current = null;
            setEdgeDx(0);
          }}
        >
          <div className="absolute inset-0 flex flex-col min-h-0 min-w-0">
            {activeChannel ? channelNode : showAIChat ? aiNode : conversation}
          </div>
          {detailsNode && (
            <div className="fixed inset-0 z-40 bg-background-primary animate-slide-in-right overflow-y-auto">
              {detailsNode}
            </div>
          )}
        </div>
      </FlopramBackground>
    );
  }

  const activeTitle = secondary ? TITLES[secondary] : TITLES[tab];
  const transitionKey = secondary ? `s:${secondary}` : `t:${tab}`;

  // The chats page owns its rich identity header + floating compose action,
  // so the shell stays slim there (logo rail only, no duplicate titles).
  const chatsOwnsHeader = tab === "chats" && !secondary;
  const callsOwnsHeader = secondary === "calls";
  // Updates and Channels panels render their own rich title + controls; keep
  // only a slim brand row so phones don't stack two headers.
  const panelsOwnTitle = !secondary && (tab === "updates" || tab === "channels");
  const defaultActions: Partial<Record<Destination, ReactNode>> = {};
  const actions = headerActions?.[tab] ?? defaultActions[tab] ?? null;

  const YouAvatarIcon = ({ className }: { className?: string }) => (
    <YouDockAvatar avatar={user?.avatar} username={user?.username} className={className} />
  );

  return (
    <FlopramBackground fill variant="universe">
      <div className="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden">
        {/* Chats gets a compact branded row with global search and Ghost Mode. */}
        {chatsOwnsHeader ? (
          <div className="safe-area-top flex-shrink-0">
            <div className="flex items-center gap-2 px-4 pt-3 pb-2">
              <button
                onClick={() => goTab("home")}
                aria-label="Home"
                title="Home"
                className="flex-shrink-0 rounded-full active:scale-95 transition-transform"
              >
                <Logo variant="icon" size="sm" />
              </button>
              <span className="text-sm font-semibold text-ink-primary">Chats</span>
              <div className="flex-1 min-w-0" />
              <GhostModeButton onOpen={props.onOpenGhost} />
              <GlobalSearch onSelectChat={props.onSelectChat} chats={chats} />
              <HeaderActionButton onClick={props.onNewChat} label="New conversation">
                <Plus className="w-5 h-5" />
              </HeaderActionButton>
            </div>
          </div>
        ) : panelsOwnTitle ? (
          <div className="safe-area-top flex-shrink-0">
            <div className="flex items-center gap-2 px-4 pt-3 pb-2">
              <button
                onClick={() => goTab("home")}
                aria-label="Home"
                title="Home"
                className="flex-shrink-0 rounded-full active:scale-95 transition-transform"
              >
                <Logo variant="icon" size="sm" />
              </button>
              <span className="text-sm font-semibold text-ink-primary">{activeTitle}</span>
              <div className="flex-1 min-w-0" />
              <HeaderActionButton onClick={() => setGridOpen(true)} label="More destinations">
                <span className="relative">
                  <LayoutGrid className="w-5 h-5" />
                  {hasUnviewedStatus && (
                    <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-ink-950" />
                  )}
                </span>
              </HeaderActionButton>
              <button
                onClick={() => goTab("you")}
                aria-label="Your profile"
                className="w-11 h-11 rounded-full overflow-hidden border flex items-center justify-center text-sm font-bold text-ink-primary active:scale-95 transition-all flex-shrink-0 bg-white/[0.06] border-white/10"
              >
                {user?.avatar ? (
                  <img src={user.avatar} alt="" className="w-full h-full object-cover" />
                ) : (
                  user?.username?.charAt(0).toUpperCase() || "?"
                )}
              </button>
            </div>
          </div>
        ) : callsOwnsHeader ? null : (
        <div className="safe-area-top flex-shrink-0">
          <div className="flex items-center gap-3 px-5 pt-4 pb-3">
            {secondary ? (
              <HeaderActionButton onClick={() => setSecondary(null)} label="Back">
                <ChevronLeft className="w-5 h-5" />
              </HeaderActionButton>
            ) : (
              <button
                onClick={() => goTab("home")}
                aria-label="Home"
                title="Home"
                className="flex-shrink-0 rounded-full active:scale-95 transition-transform"
              >
                <Logo variant="icon" size="sm" />
              </button>
            )}
            <div className="flex-1 min-w-0">
              <h1 className="text-[24px] font-bold tracking-tight text-ink-primary leading-none truncate">
                {activeTitle}
              </h1>
            </div>
            {actions}
            <HeaderActionButton onClick={() => setGridOpen(true)} label="More destinations">
              <span className="relative">
                <LayoutGrid className="w-5 h-5" />
                {hasUnviewedStatus && (
                  <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-ink-950" />
                )}
              </span>
            </HeaderActionButton>
            <button
              onClick={() => goTab("you")}
              aria-label="Your profile"
              className={`w-11 h-11 rounded-full overflow-hidden border flex items-center justify-center text-sm font-bold text-ink-primary active:scale-95 transition-all flex-shrink-0 ${
                tab === "you" && !secondary
                  ? "border-sky-400/50 shadow-glow-soft"
                  : "bg-white/[0.06] border-white/10"
              }`}
            >
              {user?.avatar ? (
                <img src={user.avatar} alt="" className="w-full h-full object-cover" />
              ) : (
                user?.username?.charAt(0).toUpperCase() || "?"
              )}
            </button>
          </div>
        </div>
        )}

        {/* Content */}
        <div className="flex-1 min-h-0 min-w-0 overflow-hidden relative">
          <PageTransition transitionKey={`${transitionKey}:${showSaved}`} className="h-full min-h-0 flex flex-col">
            {secondary === null && tab === "home" && (
              <HomeView
                user={user}
                chats={chats}
                statusGroups={statusGroups}
                recentCalls={recentCalls}
                onSelectChat={props.onSelectChat}
                onNewChat={props.onNewChat}
                onOpenAssistant={() => openSecondary("assistant")}
                onOpenCalls={() => openSecondary("calls")}
                onOpenSaved={openSavedFromAnywhere}
                onOpenChannels={() => goTab("channels")}
                onOpenUpdates={() => goTab("updates")}
                onOpenDiscover={props.onOpenDiscover}
              />
            )}
            {secondary === null && tab === "chats" && (
              showSaved ? (
                <div className="h-full min-h-0 animate-slide-in-right">
                  <Suspense fallback={<PanelFallback />}>
                    <SavedMessagesPanel onBack={props.onSavedBack} onOpenChat={() => {}} />
                  </Suspense>
                </div>
              ) : (
                <ConversationList
                  chats={chats}
                  users={users}
                  activeChat={activeChat}
                  onChatAction={props.onChatAction}
                  onSelectChat={props.onSelectChat}
                  onSelectUser={props.onSelectUser}
                  onNewChat={props.onNewChat}
                  onOpenGhost={props.onOpenGhost}
                  onOpenChambers={props.onOpenChambers}
                  onNewBroadcast={props.onNewBroadcast}
                  onOpenSaved={props.onOpenSaved}
                  onOpenFolders={props.onOpenFolders}
                  folders={folders}
                  activeFolder={activeFolder}
                  onSelectFolder={props.onSelectFolder}
                  typingUsers={typingUsers}
                  statusGroups={statusGroups}
                  broadcastLists={broadcastLists}
                  onReplyToStatus={props.onReplyToStatus}
                  onStatusesViewed={props.onStatusesViewed}
                />
              )
            )}
            {secondary === null && tab === "spaces" && (
              <Suspense fallback={<PanelFallback />}>
                <CommunitiesPanel users={users} onSelectChat={props.onSelectChat} />
              </Suspense>
            )}
            {secondary === null && tab === "channels" && (
              <Suspense fallback={<PanelFallback />}>
                <ChannelsPanel users={users} onSelectChannel={props.onSelectChannel} />
              </Suspense>
            )}
            {secondary === null && tab === "updates" && (
              <Suspense fallback={<PanelFallback />}>
                <StatusPanel chats={chats} onReplyToStatus={props.onReplyToStatus} onViewerChange={setStatusViewerOpen} />
              </Suspense>
            )}
            {secondary === null && tab === "you" && (
              <YouPanel
                user={user}
                onOpenSaved={openSavedFromAnywhere}
                onOpenOrders={props.onOpenOrders}
                onOpenFolders={props.onOpenFolders}
                onOpenGhost={() => props.onOpenGhost("", "")}
                onOpenChambers={props.onOpenChambers}
                onOpenSettings={() => openSecondary("settings")}
              />
            )}
            {secondary === "calls" && (
              <Suspense fallback={<PanelFallback />}>
                <CallsPanel refreshKey={callRefreshKey} onStartCall={props.onStartCall} />
              </Suspense>
            )}
            {secondary === "assistant" && !showAIChat && (
              <Suspense fallback={<PanelFallback />}>
                <AIPanel
                  onChatStart={props.onAIChatStart}
                  chats={chats}
                  currentUserId={user?.id}
                  onOpenChat={(c) => props.onSelectChat(c)}
                />
              </Suspense>
            )}
            {secondary === "files" && (
              <FilesView chats={chats} onSelectChat={props.onSelectChat} />
            )}
            {secondary === "payments" && (
              <PaymentsView currentUserId={user?.id} />
            )}
            {secondary === "settings" && (
              <Suspense fallback={<PanelFallback />}>
                <SettingsPanel
                  initialView={props.settingsSignal?.view}
                  onOpenChat={(u, tx) => {
                    setSecondary(null);
                    props.onOpenChat(u, tx);
                  }}
                />
              </Suspense>
            )}
          </PageTransition>
        </div>

        {/* Floating dock */}
        {!statusViewerOpen && <FloatingDock
          tone="blue"
          activeId={
            secondary === "settings" || secondary === "files" || secondary === "payments"
              ? "you"
              : secondary || tab
          }
          items={[
              {
                id: "chats",
                label: "Chats",
                Icon: MessageCircle,
                badge: totalUnread > 0 ? (totalUnread > 99 ? "99+" : `${totalUnread}`) : null,
              },
              { id: "updates", label: "Updates", Icon: CircleDot, dot: hasUnviewedStatus },
              {
                id: "channels",
                label: "Channels",
                Icon: PanelsTopLeft,
                badge: channelsBadge > 0 ? (channelsBadge > 9 ? "9+" : `${channelsBadge}`) : null,
              },
              {
                id: "calls",
                label: "Calls",
                Icon: Phone,
                badge: callsBadge > 0 ? (callsBadge > 9 ? "9+" : `${callsBadge}`) : null,
              },
              { id: "spaces", label: "Communities", Icon: UsersRound },
              { id: "assistant", label: "AI", Icon: Sparkles },
              { id: "you", label: "You", Icon: YouAvatarIcon, badge: youBadge, dot: updatesDot },
            ]}
            onSelect={(id) => {
              if (id === "calls" || id === "assistant") openSecondary(id);
              else goTab(id as Destination);
            }}
        />}

        {/* Secondary destinations */}
        {gridOpen && (
          <BottomSheet title="Explore" onClose={() => setGridOpen(false)}>
            <div className="grid grid-cols-3 gap-2.5 pb-2">
              {SECONDARY.map(({ id, label, Icon, hint }) => (
                <button
                  key={id}
                  onClick={() => openSecondary(id)}
                  className="flex flex-col items-center gap-2 py-4 px-2 rounded-2xl bg-white/[0.04] border border-white/[0.06] active:scale-95 transition-transform text-center"
                >
                  <span className="relative w-12 h-12 rounded-2xl bg-gradient-to-br from-brand-500/25 to-accent-violet/25 border border-white/10 flex items-center justify-center">
                    <Icon className="w-5 h-5 text-white" />
                  </span>
                  <span>
                    <span className="block text-[13px] font-medium text-ink-primary">{label}</span>
                    <span className="block text-[10px] text-white/35 mt-0.5 leading-tight">{hint}</span>
                  </span>
                </button>
              ))}
              <button
                onClick={() => {
                  setGridOpen(false);
                  props.onOpenGhost("", "");
                }}
                className="flex flex-col items-center gap-2 py-4 px-2 rounded-2xl bg-white/[0.04] border border-white/[0.06] active:scale-95 transition-transform text-center"
              >
                <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-zinc-500/25 to-zinc-700/25 border border-white/10 flex items-center justify-center">
                  <Ghost className="w-5 h-5 text-white" />
                </span>
                <span>
                  <span className="block text-[13px] font-medium text-ink-primary">Ghost</span>
                  <span className="block text-[10px] text-white/35 mt-0.5 leading-tight">Vanishing chats</span>
                </span>
              </button>
            </div>
          </BottomSheet>
        )}
      </div>
    </FlopramBackground>
  );
}
