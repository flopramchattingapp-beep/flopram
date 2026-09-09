"use client";

import { lazy, Suspense, useRef, useState, type ReactNode } from "react";
import {
  MessageCircle,
  CircleDot,
  Phone,
  Settings,
  Menu,
  X,
  Plus,
  Users,
  Megaphone,
  Sparkles,
  Bookmark,
  Ghost,
  Folder,
  RadioTower,
} from "lucide-react";
import type { Chat, User, Channel, StatusGroup } from "@/lib/types";
import ConversationList from "@/components/ConversationList";
import type { ChatListAction } from "@/components/mobile/ChatActionSheet";

const StatusPanel = lazy(() => import("@/components/StatusPanel"));
const CallsPanel = lazy(() => import("@/components/CallsPanel"));
const CommunitiesPanel = lazy(() => import("@/components/CommunitiesPanel"));
const ChannelsPanel = lazy(() => import("@/components/ChannelsPanel"));
const ChannelView = lazy(() => import("@/components/ChannelView"));
const SettingsPanel = lazy(() => import("@/components/SettingsPanel"));
const AIPanel = lazy(() => import("@/components/AIPanel"));
const AIChatWindow = lazy(() => import("@/components/AIChatWindow"));
const SavedMessagesPanel = lazy(() => import("@/components/SavedMessagesPanel"));

type MobileTab =
  | "chats"
  | "status"
  | "calls"
  | "settings"
  | "communities"
  | "channels"
  | "ai";

interface MobileShellProps {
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
  onSelectFolder: (id: string | null) => void;
  onChatAction?: (action: ChatListAction, chat: Chat) => void;
  /** Leave the current conversation view (edge-swipe / system back target). */
  onBack?: () => void;
  onReplyToStatus: (
    statusUserId: string,
    statusUsername?: string,
    _statusId?: string,
    text?: string,
    preview?: string
  ) => void;
  onStatusesViewed: () => void;
  onOpenGhost: (roomId: string, code: string) => void;
  onAIChatStart: (msg?: string) => void;
  onAIBack: () => void;
  onSelectChannel: (ch: Channel | null) => void;
  onSavedBack: () => void;
  conversation: ReactNode;
  channelNode: ReactNode | null;
  aiNode: ReactNode | null;
  detailsNode: ReactNode | null;
}

const TAB_TITLES: Record<MobileTab, string> = {
  chats: "Chats",
  status: "Updates",
  calls: "Calls",
  settings: "Settings",
  communities: "Communities",
  channels: "Channels",
  ai: "AI Assistant",
};

function PanelFallback() {
  return (
    <div className="flex-1 min-h-0 flex items-center justify-center">
      <div className="w-8 h-8 rounded-full border-2 border-white/10 border-t-emerald-500 animate-spin" />
    </div>
  );
}

/**
 * Phone-first Flopram shell (WhatsApp-style): bottom tab bar, full-screen
 * panes with slide transitions, FAB for new chats, overflow sheet for
 * secondary destinations. Rendered instead of the desktop 3-pane layout
 * when running on a phone/tablet. Desktop JSX is untouched.
 */
export default function MobileShell(props: MobileShellProps) {
  const {
    user,
    chats,
    users,
    activeChat,
    activeChannel,
    showAIChat,
    aiInitialMessage,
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
  } = props;

  const [tab, setTab] = useState<MobileTab>("chats");
  const [moreOpen, setMoreOpen] = useState(false);
  // Edge-swipe-to-back: drag offset while the finger is down.
  const [edgeDx, setEdgeDx] = useState(0);
  const edgeStart = useRef<{ x: number; y: number } | null>(null);

  const inConversation = !!(activeChat || activeChannel || showAIChat);
  const totalUnread = chats.reduce((n, c) => n + (c.unreadCount || 0), 0);
  const hasUnviewedStatus = statusGroups.some((g) => !g.allViewed);

  const goTab = (t: MobileTab) => {
    setTab(t);
    setMoreOpen(false);
  };

  // ---- Full-screen conversation (slide-in, no tab bar, no back button:
  // back is the left-edge swipe / Android system back) ----
  // The inner absolute wrapper gives children a DEFINITE height: percent
  // heights inside indefinite flex columns resolve to auto on some
  // WebViews, growing the chat unbounded and pushing the composer below
  // the fold where body overflow:hidden makes it unreachable.
  if (inConversation) {
    return (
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
          <div className="fixed inset-0 z-40 bg-gray-950 animate-slide-in-right overflow-y-auto">
            {detailsNode}
          </div>
        )}
      </div>
    );
  }

  const moreItems = [
    { id: "communities", label: "Communities", Icon: Users },
    { id: "channels", label: "Channels", Icon: Megaphone },
    { id: "ai", label: "AI Assistant", Icon: Sparkles },
    { id: "saved", label: "Saved Messages", Icon: Bookmark },
    { id: "ghost", label: "Ghost Mode", Icon: Ghost },
    { id: "folders", label: "Chat Folders", Icon: Folder },
    { id: "broadcast", label: "New Broadcast", Icon: RadioTower },
  ] as const;

  const openMoreItem = (id: (typeof moreItems)[number]["id"]) => {
    setMoreOpen(false);
    if (id === "communities" || id === "channels" || id === "ai") {
      setTab(id);
    } else if (id === "saved") {
      props.onOpenSaved();
    } else if (id === "ghost") {
      props.onOpenGhost("", "");
    } else if (id === "folders") {
      props.onOpenFolders();
    } else if (id === "broadcast") {
      props.onNewBroadcast();
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Phone app bar */}
      <div className="safe-area-top flex-shrink-0 bg-gray-950/90 backdrop-blur-xl border-b border-white/[0.06]">
        <div className="flex items-center gap-3 px-4 pt-3 pb-2.5">
          <h1 className="text-[22px] font-bold tracking-tight text-white flex-1">
            {TAB_TITLES[tab]}
          </h1>
          {tab === "chats" && totalUnread > 0 && (
            <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-emerald-500 text-[#050508] text-[11px] font-bold flex items-center justify-center">
              {totalUnread > 99 ? "99+" : totalUnread}
            </span>
          )}
          <button
            onClick={() => setTab("settings")}
            aria-label="Open settings"
            className="w-9 h-9 rounded-full overflow-hidden bg-white/[0.06] border border-white/10 flex items-center justify-center text-sm font-bold text-white active:scale-95 transition-transform"
          >
            {user?.avatar ? (
              <img src={user.avatar} alt="" className="w-full h-full object-cover" />
            ) : (
              user?.username?.charAt(0).toUpperCase() || "?"
            )}
          </button>
        </div>
      </div>

      {/* Tab content */}
      <div className="flex-1 min-h-0 overflow-hidden relative">
        {tab === "chats" &&
          (showSaved ? (
            <div className="h-full animate-slide-in-right">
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
          ))}
        {tab === "status" && (
          <Suspense fallback={<PanelFallback />}>
            <StatusPanel chats={chats} onReplyToStatus={props.onReplyToStatus} />
          </Suspense>
        )}
        {tab === "calls" && (
          <Suspense fallback={<PanelFallback />}>
            <CallsPanel refreshKey={callRefreshKey} />
          </Suspense>
        )}
        {tab === "settings" && (
          <Suspense fallback={<PanelFallback />}>
            <SettingsPanel />
          </Suspense>
        )}
        {tab === "communities" && (
          <Suspense fallback={<PanelFallback />}>
            <CommunitiesPanel users={users} onSelectChat={props.onSelectChat} />
          </Suspense>
        )}
        {tab === "channels" && !activeChannel && (
          <Suspense fallback={<PanelFallback />}>
            <ChannelsPanel users={users} onSelectChannel={props.onSelectChannel} />
          </Suspense>
        )}
        {tab === "ai" && !showAIChat && (
          <Suspense fallback={<PanelFallback />}>
            <AIPanel onChatStart={props.onAIChatStart} />
          </Suspense>
        )}
      </div>

      {/* FAB — new chat */}
      {tab === "chats" && !showSaved && (
        <button
          onClick={props.onNewChat}
          aria-label="New chat"
          className="absolute bottom-24 right-4 z-30 w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-glow-blue active:scale-95 transition-transform"
        >
          <Plus className="w-7 h-7" />
        </button>
      )}

      {/* Bottom tab bar */}
      <nav className="flex-shrink-0 bg-gray-950/95 backdrop-blur-xl border-t border-white/[0.06] safe-area-bottom">
        <div className="grid grid-cols-5 px-1 pt-1.5">
          <MobileTabButton
            active={tab === "chats"}
            onClick={() => goTab("chats")}
            Icon={MessageCircle}
            label="Chats"
            badge={totalUnread > 0 ? (totalUnread > 99 ? "99+" : `${totalUnread}`) : null}
          />
          <MobileTabButton
            active={tab === "status"}
            onClick={() => goTab("status")}
            Icon={CircleDot}
            label="Status"
            dot={hasUnviewedStatus}
          />
          <MobileTabButton
            active={tab === "calls"}
            onClick={() => goTab("calls")}
            Icon={Phone}
            label="Calls"
          />
          <MobileTabButton
            active={tab === "settings"}
            onClick={() => goTab("settings")}
            Icon={Settings}
            label="Settings"
          />
          <MobileTabButton
            active={moreOpen || tab === "communities" || tab === "channels" || tab === "ai"}
            onClick={() => setMoreOpen(true)}
            Icon={Menu}
            label="More"
          />
        </div>
      </nav>

      {/* More bottom sheet */}
      {moreOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" onClick={() => setMoreOpen(false)}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <div
            className="relative w-full bg-gray-900 border-t border-gray-800 rounded-t-3xl p-4 pb-8 animate-slideIn max-h-[70vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1.5 bg-gray-700 rounded-full mx-auto mb-4" />
            <div className="grid grid-cols-4 gap-3">
              {moreItems.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  onClick={() => openMoreItem(id)}
                  className="flex flex-col items-center gap-2 py-3 rounded-2xl bg-white/[0.04] border border-white/[0.06] active:scale-95 transition-transform"
                >
                  <span className="w-11 h-11 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center">
                    <Icon className="w-5 h-5 text-white" />
                  </span>
                  <span className="text-[10px] text-white/70 text-center leading-tight">{label}</span>
                </button>
              ))}
            </div>
            <button
              onClick={() => setMoreOpen(false)}
              aria-label="Close menu"
              className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/[0.06] flex items-center justify-center text-white/60"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function MobileTabButton({
  active,
  onClick,
  Icon,
  label,
  badge,
  dot,
}: {
  active: boolean;
  onClick: () => void;
  Icon: typeof MessageCircle;
  label: string;
  badge?: string | null;
  dot?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className={`relative flex flex-col items-center gap-1 py-1.5 rounded-xl min-h-[52px] active:scale-95 transition-all ${
        active ? "text-emerald-400" : "text-white/40"
      }`}
    >
      {active && <span className="absolute -top-[7px] w-8 h-[3px] rounded-full bg-emerald-500" />}
      <span className="relative">
        <Icon className="w-6 h-6" strokeWidth={active ? 2.4 : 1.8} />
        {badge && (
          <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-500 text-[#050508] text-[10px] font-bold flex items-center justify-center">
            {badge}
          </span>
        )}
        {dot && !badge && (
          <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-gray-950" />
        )}
      </span>
      <span className={`text-[10px] leading-none ${active ? "font-semibold" : "font-medium"}`}>{label}</span>
    </button>
  );
}
