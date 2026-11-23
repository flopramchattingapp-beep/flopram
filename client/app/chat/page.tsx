"use client";

import { lazy, Suspense, useState, useEffect, useCallback, useRef } from "react";
import { MessageCircle } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { useSocket } from "@/hooks/useSocket";
import { useChat } from "@/hooks/useChat";
import { useDeviceContext } from "@/context/DeviceContext";
import { useHardwareBack } from "@/hooks/useHardwareBack";
import { useNativeNotify, NATIVE_OPEN_CHAT_EVENT } from "@/hooks/useNativeNotify";
import FlopramShell from "@/components/mobile/FlopramShell";
import { useNotifications } from "@/hooks/useNotifications";
import { useToast } from "@/components/ToastProvider";
import OnboardingWizard from "@/components/onboarding/OnboardingWizard";
import FeatureGuideModal from "@/components/onboarding/FeatureGuide";
import { isOnboardingComplete, shouldShowGuide, markGuideSeen } from "@/lib/onboarding";
import { getNotifPrefs, bumpTaskbarBadge, clearTaskbarBadge, startRingtone } from "@/lib/notifPrefs";
import NavigationSidebar from "@/components/NavigationSidebar";
import HomeView from "@/components/HomeView";
import type { Destination } from "@/components/nav";
import ConversationList from "@/components/ConversationList";
import ChatWindow from "@/components/ChatWindow";
import GroupInfoPanel from "@/components/GroupInfoPanel";
import VideoCall from "@/components/VideoCall";
import GroupCallScreen from "@/components/GroupCallScreen";
import NewChatModal from "@/components/NewChatModal";
import GhostChat from "@/components/GhostChat";
import Logo from "@/components/Logo";
import GhostModeButton from "@/components/GhostModeButton";
import NewBroadcastModal from "@/components/NewBroadcastModal";
import UserProfileModal from "@/components/UserProfileModal";
import ForwardModal from "@/components/ForwardModal";
import GlobalSearch from "@/components/GlobalSearch";
import SavedMessagesPanel from "@/components/SavedMessagesPanel";
import BusinessDiscovery from "@/components/BusinessDiscovery";
import OrdersView from "@/components/OrdersView";
import ChatFolderModal from "@/components/ChatFolderModal";
import ReminderNotifier from "@/components/ReminderNotifier";
import { unlockCallAudio } from "@/lib/callAudio";
import { statusApi, adminApi, broadcastApi, messagesApi, chatsApi, chatExtrasApi, notificationsApi } from "@/lib/api";
import { readCache, writeCache } from "@/lib/offlineCache";
import { flushOutbox } from "@/lib/outbox";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { setOrdersUnreadCount, bumpOrdersUnread, markOrdersSeen } from "@/lib/badges";
import { launchApi } from "@/lib/api";
import { Message, User, Channel, StatusGroup, TransactionContext, TransactionRequest } from "@/lib/types";
import type { ChatListAction } from "@/components/mobile/ChatActionSheet";

const StatusPanel = lazy(() => import("@/components/StatusPanel"));
const CallsPanel = lazy(() => import("@/components/CallsPanel"));
const CommunitiesPanel = lazy(() => import("@/components/CommunitiesPanel"));
const ChannelsPanel = lazy(() => import("@/components/ChannelsPanel"));
const ChannelView = lazy(() => import("@/components/ChannelView"));
const SettingsPanel = lazy(() => import("@/components/SettingsPanel"));
const AIPanel = lazy(() => import("@/components/AIPanel"));
const AIChatWindow = lazy(() => import("@/components/AIChatWindow"));
const AdminPanel = lazy(() => import("@/components/AdminPanel"));

function Splash({ small }: { small?: boolean }) {
  return (
    <div className={`h-full flex flex-col items-center justify-center bg-gray-950 ${small ? "gap-2" : "gap-4"}`}>
      <Logo size={small ? "md" : "lg"} />
      <span className={`text-white font-semibold tracking-tight ${small ? "text-base" : "text-2xl"}`}>Flopram</span>
      <div className="flex gap-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-bounce" />
        <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-bounce [animation-delay:150ms]" />
        <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-bounce [animation-delay:300ms]" />
      </div>
    </div>
  );
}

function PanelLoader() {
  return (
    <div className="flex-1 min-h-0">
      <Splash small />
    </div>
  );
}

export default function ChatPage() {
  return (
    <Suspense fallback={<Splash />}>
      <ChatPageInner />
    </Suspense>
  );
}

function ChatPageInner() {
  const { user } = useAuth();
  const { isMobile } = useDeviceContext();
  const searchParams = useSearchParams();
  const [showAdmin, setShowAdmin] = useState(false);
  const [adminVerified, setAdminVerified] = useState(false);
  const {
    chats, users, messages, activeChat, loading,
    loadChats, loadUsers, selectChat, createChat, createGroup,
    updateGroup, updateMemberRole, addMembers, removeMember, leaveGroup, deleteGroup,
    updateChatFromSocket, removeChatFromState,
    addMessage, addOptimisticMessage, failOptimisticMessage, removeMessage, updateMessage, updateMessageReaction, updateMessageRead,
    setActiveChat,
  } = useChat(user?.id);

  const online = useOnlineStatus();

  // Drain the persistent offline outbox: at launch, whenever connectivity
  // returns, and every 20s while online. Messages are merged into the
  // visible conversation only when their chat is the open one — the chat
  // list preview (lastMessage) updates for every delivered row.
  useEffect(() => {
    if (!user?.id || !online) return;
    let cancelled = false;
    const drain = async () => {
      const delivered = await flushOutbox(user.id);
      if (cancelled) return;
      for (const m of delivered) {
        if (m.chatId === activeChat?.id) addMessage(m);
      }
    };
    void drain();
    const iv = setInterval(drain, 20_000);
    return () => {
      cancelled = true;
      clearInterval(iv);
    };
  }, [user?.id, online, activeChat?.id, addMessage]);

  const [activeNav, setActiveNav] = useState<Destination>("chats");
  /** Contextual full views (Calls history, Assistant). Never dock tabs. */
  const [contextView, setContextView] = useState<"calls" | "assistant" | null>(null);
  const [showNewChat, setShowNewChat] = useState(false);
const [ghostRoom, setGhostRoom] = useState<{ roomId: string; code: string } | null>(null);
const [ghostInitialView, setGhostInitialView] = useState<"ghost" | "chambers">("ghost");
const [showGhost, setShowGhost] = useState(false);
  const [aiInitialMessage, setAiInitialMessage] = useState<string | undefined>(undefined);
  const [aiContextLabel, setAiContextLabel] = useState<string | undefined>(undefined);
  const [showAIChat, setShowAIChat] = useState(false);
  const [showGroupInfo, setShowGroupInfo] = useState(false);
  const [viewProfile, setViewProfile] = useState<User | null>(null);
  const [activeChannel, setActiveChannel] = useState<Channel | null>(null);
  const [callState, setCallState] = useState<{
    type: "voice" | "video";
    incoming: boolean;
    chatId: string;
    calleeId?: string;
    calleeAvatar?: string | null;
    callerId?: string;
    callerName?: string;
    callerAvatar?: string | null;
    signalData?: any;
  } | null>(null);
  const [callRefreshKey, setCallRefreshKey] = useState(0);
  const [forwardMessage, setForwardMessage] = useState<Message | null>(null);
  const [typingUsers, setTypingUsers] = useState<Record<string, { userId: string; username: string }>>({});
  const [statusGroups, setStatusGroups] = useState<StatusGroup[]>([]);
  const loadStatusGroups = useCallback(async () => {
    try {
      const data = await statusApi.list();
      setStatusGroups(data);
      // Persist for offline launches (stale-while-revalidate).
      writeCache(user?.id, "statuses", data);
    } catch {
      const cached = readCache<StatusGroup[]>(user?.id, "statuses");
      if (cached) setStatusGroups(cached);
    }
  }, [user?.id]);
  useEffect(() => { loadStatusGroups(); }, [loadStatusGroups]);
  const [broadcastLists, setBroadcastLists] = useState<any[]>([]);
  const [showNewBroadcast, setShowNewBroadcast] = useState(false);
  const [showSaved, setShowSaved] = useState(false);
  const [showDiscover, setShowDiscover] = useState(false);
  const [showOrders, setShowOrders] = useState(false);
  // Seed the orders/portfolio dock badge from the server's authoritative
  // unread transaction-event count; the tx-event socket keeps it live.
  useEffect(() => {
    if (!user?.id) return;
    notificationsApi.unreadCount()
      .then((d: any) => setOrdersUnreadCount(user.id, Number(d?.unread) || 0))
      .catch(() => {});
  }, [user?.id]);

  // Opening Orders/Portfolio clears the dock badge and marks the events
  // read server-side so the count stays true after reloads.
  useEffect(() => {
    if (!showOrders || !user?.id) return;
    markOrdersSeen(user.id);
    notificationsApi.list(50)
      .then((rows: any[]) => {
        (Array.isArray(rows) ? rows : [])
          .filter((r) => r && r.read === false && r.id)
          .slice(0, 50)
          .forEach((r) => {
            notificationsApi.markRead(r.id).catch(() => {});
          });
      })
      .catch(() => {});
  }, [showOrders, user?.id]);  /** Owner deep-link into Settings → Business (from your own public profile). */
  const [manageSignal, setManageSignal] = useState<{ view: "business"; nonce: number } | null>(null);
  /** One-shot editable inquiry draft for a freshly opened business chat. */
  const [inquiryDraft, setInquiryDraft] = useState<{ chatId: string; text: string } | null>(null);
  /** Navigate Settings to one transaction's existing detail (from chat). */
  const [txViewSignal, setTxViewSignal] = useState<{
    view: "orders" | "bookings" | "activity";
    id: string;
    nonce: number;
  } | null>(null);
  /** Live transaction projection for one open conversation (Stage 15).
   *  Client-held and replaced on explicit open — never persisted, so a
   *  status change shows fresh on the next open. */
  const [txContext, setTxContext] = useState<{ chatId: string; context: TransactionContext } | null>(null);
  const [showFolderModal, setShowFolderModal] = useState(false);
  const [folders, setFolders] = useState<any[]>([]);
  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  const { showNotification, requestPermission, permission, subscribeToPush } = useNotifications(user?.id);
  const { notifyMessage, notifyCall, clearCallNotification } = useNativeNotify();

  // Tapping a native system notification deep-links into the chat.
  useEffect(() => {
    const onOpen = (e: Event) => {
      const chatId = (e as CustomEvent<{ chatId: string }>).detail?.chatId;
      if (!chatId) return;
      const chat = chatsRef.current.find((c) => c.id === chatId);
      if (chat) {
        selectChat(chat as any);
        setActiveNav("chats");
      }
    };
    window.addEventListener(NATIVE_OPEN_CHAT_EVENT, onOpen as EventListener);
    return () => window.removeEventListener(NATIVE_OPEN_CHAT_EVENT, onOpen as EventListener);
  }, [selectChat]);

  // Inline reply typed straight into the notification shade (RemoteInput):
  // the native ReplyReceiver dispatches this event with the chat id and the
  // typed text; send it over the normal REST path. Deliberately simple —
  // no optimistic bubble (the app is backgrounded; the chat reloads on open).
  useEffect(() => {
    const onQuickReply = (e: Event) => {
      const { chatId, text } = (e as CustomEvent<{ chatId: string; text: string }>).detail || {};
      const trimmed = (text || "").trim();
      if (!chatId || !trimmed) return;
      messagesApi.send(chatId, { text: trimmed }).catch(() => {});
    };
    window.addEventListener("flopram:quick-reply", onQuickReply as EventListener);
    return () => window.removeEventListener("flopram:quick-reply", onQuickReply as EventListener);
  }, []);
  const { addToast } = useToast();
  const [showOnboardingWizard, setShowOnboardingWizard] = useState(false);
  const [activeGuide, setActiveGuide] = useState<string | null>(null);
  const { isNative } = useDeviceContext();

  // Native first-launch: if onboarding not done, show wizard before anything else
  useEffect(() => {
    if (isNative && user && !isOnboardingComplete()) {
      setShowOnboardingWizard(true);
    }
  }, [isNative, user]);

  // Feature guides: show once on first visit/click, then never again unless app updates
  useEffect(() => {
    if (showOnboardingWizard) return;
    const map: Record<string, string> = {
      chats: "ghost",
      communities: "communities",
      channels: "channels",
      updates: "status",
      ai: "ai",
      settings: "business",
    };
    const gid = map[activeNav];
    if (gid && shouldShowGuide(gid)) {
      // Small delay so panel transition finishes
      const t = setTimeout(() => setActiveGuide(gid), 400);
      return () => clearTimeout(t);
    }
  }, [activeNav, showOnboardingWizard]);

  const handleGuideClose = () => {
    if (activeGuide) markGuideSeen(activeGuide);
    setActiveGuide(null);
  };

  const loadBroadcastLists = useCallback(async () => {
    try {
      const data = await broadcastApi.list();
      setBroadcastLists(data);
    } catch {}
  }, []);

  const loadFolders = useCallback(async () => {
    try {
      const data = await launchApi.getFolders();
      setFolders(data);
    } catch {}
  }, []);

  useEffect(() => { loadFolders(); }, [loadFolders]);

  useEffect(() => {
    const onVis = () => { if (document.visibilityState === "visible") clearTaskbarBadge(); };
    document.addEventListener("visibilitychange", onVis);
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); window.location.hash = "search"; const inp = document.querySelector<HTMLInputElement>('input[placeholder*="Search"]'); inp?.focus(); }
      if (e.key === "Escape") { setShowNewChat(false); setShowNewBroadcast(false); }
      if ((e.ctrlKey || e.metaKey) && e.key === ",") { e.preventDefault(); }
    };
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("visibilitychange", onVis); window.removeEventListener("keydown", onKey); };
  }, []);

  useEffect(() => {
    if (callState?.incoming) {
      const p = getNotifPrefs();
      const stop = startRingtone({ sound: p.ringtone, vibrate: p.vibrate });
      return stop;
    }
  }, [callState?.incoming]);

  useEffect(() => {
    if (permission === "granted" && user?.id) {
      subscribeToPush();
    }
  }, [permission, user?.id, subscribeToPush]);

  const groupCallRef = useRef<{ chatId: string } | null>(null);
  const chatsRef = useRef<{ id: string; name: string | null }[]>([]);
  useSocket({
    // Transaction events (order created/status changed, payment succeeded/
    // failed, bookings) feed the You-tab dock badge. Server unread count is
    // authoritative; this socket bump keeps it live between refreshes.
    onTxEvent: () => {
      if (user?.id) bumpOrdersUnread(user.id);
    },
    onMessage: (message) => {
      if (message.chatId === activeChat?.id) {
        addMessage(message);
      }
      if (message.senderId !== user?.id) {
        const prefs = getNotifPrefs();
        const chatObj = chats.find((c) => c.id === message.chatId);
        if (chatObj?.isGroup ? !prefs.groups : !prefs.messages) return;
        const senderName = message.sender?.username || "Someone";
        const chatName = chatObj?.isGroup ? (chatObj.name || "Group") : senderName;
        const previewText = message.text
          ? message.text
          : message.type === "image" ? "Photo" : message.type === "video" ? "Video" : message.type === "audio" ? "Voice note" : "Message";
        const body = prefs.previews ? (chatObj?.isGroup ? `${senderName}: ${previewText}` : previewText) : "New message";
        bumpTaskbarBadge();
        // Native shells: system-level alert when the app isn't visible.
        // No-op on web and when the chat is on screen.
        notifyMessage(chatName, body, message.chatId);
        if (prefs.banner === "always" || (prefs.banner === "app-open" && document.visibilityState !== "visible")) {
          showNotification(chatName, body, message.chatId, message.sender?.avatar || undefined);
        }
        if (!prefs.banner || prefs.banner === "never" || document.visibilityState !== "visible" || message.chatId !== activeChat?.id) {
          if (prefs.banner !== "always" || permission !== "granted") {
            addToast(chatName, body, message.chatId, message.sender?.avatar || undefined);
          }
        }
      }
    },
    onTyping: (data) => {
      setTypingUsers((prev) => ({ ...prev, [data.chatId]: { userId: data.userId, username: data.username || "Someone" } }));
    },
    onStopTyping: (data) => {
      setTypingUsers((prev) => {
        const next = { ...prev };
        delete next[data.chatId];
        return next;
      });
    },
    onUserOnline: () => { loadChats(); },
    onUserOffline: () => { loadChats(); },
    onMessagesRead: (data) => {
      // Server "messages-read" broadcast (sockets/index.ts): fired after a
      // reader's read-messages write persists userId into each message's
      // readBy. This is the sender-side live-update path — previously no
      // client subscribed, so blue ticks only appeared after reopening the
      // chat. data.userId is the authentic reader id from the authed socket
      // session; appending is idempotent in updateMessageRead.
      updateMessageRead(data.chatId, data.messageIds, data.userId);
    },
    onGroupUpdated: (data) => {
      updateChatFromSocket(data.chatId, data.chat);
      loadChats();
    },
    onAddedToGroup: (data) => {
      updateChatFromSocket(data.chatId, data.chat);
      loadChats();
    },
    onRemovedFromGroup: (data) => {
      removeChatFromState(data.chatId);
      loadChats();
    },
    onGroupDeleted: (data) => {
      removeChatFromState(data.chatId);
      loadChats();
    },
    onIncomingCall: (data) => {
      if (!getNotifPrefs().calls) return;
      notifyCall(
        `Incoming ${data.type === "video" ? "video" : "voice"} call`,
        `${data.callerName || "Someone"} is calling you`,
        data.chatId
      );
      setCallState({
        type: data.type,
        incoming: true,
        chatId: data.chatId,
        callerId: data.callerId,
        callerName: data.callerName,
        callerAvatar: data.callerAvatar || null,
        signalData: data.signalData,
      });
    },
    onSecurityAlert: (data) => {
      const when = data.time ? new Date(data.time) : new Date();
      addToast(
        "Security alert",
        `New sign-in from ${data.deviceName || "a new device"} at ${when.toLocaleTimeString()}.`,
        undefined,
        undefined
      );
    },
    onNudge: (data) => {
      addToast(
        `Nudge from ${data.sender?.username || "Someone"}`,
        "You've been nudged to read their message.",
        data.chatId,
        data.sender?.avatar
      );
    },
    onIncomingGroupCall: (data) => {
      if (!getNotifPrefs().calls) return;
      if (groupCallRef.current && groupCallRef.current.chatId === data.chatId) return;
      const chat = chatsRef.current.find((c) => c.id === data.chatId);
      notifyCall(
        `Incoming group ${data.type === "video" ? "video" : "voice"} call`,
        `${data.username ? `${data.username} started · ` : ""}${chat?.name || "Group call"}`,
        data.chatId
      );
      setGroupInvite({
        chatId: data.chatId,
        chatName: chat?.name || "Group call",
        type: data.type,
        username: data.username,
      });
    },
  });

  // Reconnect: refresh lists when the device regains connectivity.
  useEffect(() => {
    const onOnline = () => {
      loadChats();
      loadUsers();
      loadBroadcastLists();
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [loadChats, loadUsers, loadBroadcastLists]);

  useEffect(() => {
    loadChats();
    loadUsers();
    loadBroadcastLists();
    if (permission === "default") {
      requestPermission();
    }
    // Secure admin: only via server CLI with ADMIN_SECRET — no URL backdoor
    // To become admin, run on server: npm run admin:promote -- your@email.com
    if (searchParams.get("admin") === "true") {
      const secret = prompt("Enter Admin Secret:");
      if (!secret) return;
      adminApi.verify(secret).then((res) => {
        if (res.isAdmin) {
          setAdminVerified(true);
          setShowAdmin(true);
        }
      }).catch((e) => alert(e.message || "Admin verification failed"));
    }
  }, []);

  /**
   * Open the existing business DM around one live transaction. The
   * server verifies ownership, derives the counterparty, and returns
   * the chat plus a fresh context projection. On handshake failure we
   * fall back to a plain DM (duplicated here to avoid a callback cycle
   * with handleSelectUser) so messaging itself never breaks.
   */
  const openChatWithTransaction = useCallback(async (
    owner: { id: string; username: string; avatar: string | null },
    req: TransactionRequest
  ) => {
    try {
      const res: any =
        req.kind === "order"
          ? await chatsApi.orderContext(req.id)
          : await chatsApi.bookingContext(req.id);
      const chat = res?.chat;
      const context = res?.context as TransactionContext | undefined;
      if (!chat?.id || !context) throw new Error("no context");
      selectChat(chat);
      setShowDiscover(false);
      setActiveNav("chats");
      setTxContext({ chatId: chat.id, context });
    } catch {
      const chat = await createChat(owner.id);
      selectChat(chat);
      setShowNewChat(false);
      setActiveNav("chats");
    }
  }, [createChat, selectChat]);

  const handleSelectUser = useCallback(async (
    targetUser: User,
    tx?: { kind: "order" | "booking"; id: string } | null
  ) => {
    // Transaction-aware open: verified context handshake first, plain
    // DM fallback inside openChatWithTransaction on any failure.
    if (tx && (tx.kind === "order" || tx.kind === "booking") && typeof tx.id === "string" && tx.id) {
      await openChatWithTransaction(
        { id: targetUser.id, username: targetUser.username, avatar: targetUser.avatar ?? null },
        { kind: tx.kind, id: tx.id }
      );
      return;
    }
    const chat = await createChat(targetUser.id);
    selectChat(chat);
    setShowNewChat(false);
    setActiveNav("chats");
  }, [createChat, selectChat, openChatWithTransaction]);

  // Catalog item → business DM with an editable inquiry draft. Reuses the
  // existing DM flow (server returns the existing 1:1 when present); the
  // draft is ordinary composer text the user reviews and sends normally.
  const openChatWithItem = useCallback(async (
    owner: { id: string; username: string; avatar: string | null },
    itemName: string
  ) => {
    try {
      const chat = await createChat(owner.id);
      selectChat(chat);
      setShowDiscover(false);
      setActiveNav("chats");
      setInquiryDraft({ chatId: (chat as any).id, text: `Hi, I'm interested in ${itemName}.` });
    } catch {
      handleSelectUser(owner as User);
    }
  }, [createChat, selectChat, handleSelectUser]);

  // Drafts belong to the chat they were opened for; switching away drops them.
  useEffect(() => {
    if (inquiryDraft && activeChat?.id !== inquiryDraft.chatId) setInquiryDraft(null);
  }, [activeChat?.id, inquiryDraft]);

  // Transaction context belongs to the chat it was opened for too: one
  // active context at a time, replaced (never stacked) on explicit open.
  useEffect(() => {
    if (txContext && activeChat?.id !== txContext.chatId) setTxContext(null);
  }, [activeChat?.id, txContext]);

  const handleCreateGroup = useCallback(async (name: string, userIds: string[]) => {
    const chat = await createGroup(name, userIds);
    selectChat(chat);
    setShowNewChat(false);
    setActiveNav("chats");
  }, [createGroup, selectChat]);

  const handleSelectChat = useCallback((chat: any) => {
    selectChat(chat);
    setShowGroupInfo(false);
  }, [selectChat]);

  // Customer order history from an order context: close the overlay,
  // open the DM with the business through the normal flow.
  const openChatFromOrders = useCallback(async (owner: { id: string; username: string; avatar: string | null }) => {
    setShowOrders(false);
    await handleSelectUser(owner as User);
  }, [handleSelectUser]);
  // Phone long-press sheet on a conversation (mute/archive/clear/delete/info).
  const handleChatAction = useCallback(async (action: ChatListAction, chat: any) => {
    try {
      if (action === "info") {
        selectChat(chat);
        if (chat.isGroup) {
          setShowGroupInfo(true);
        } else {
          const other = (chat.members || []).find((m: any) => m.id !== user?.id);
          if (other) setViewProfile(other as User);
        }
        return;
      }
      if (action === "mute") {
        const muted = !!chat.members?.find((m: any) => m.id === user?.id)?.isMuted;
        await chatsApi.mute(chat.id, !muted);
        addToast(muted ? "Unmuted" : "Muted", muted ? "Notifications on for this chat." : "You won't be notified of new messages.");
      } else if (action === "archive") {
        const archived = !!(chat as any).myArchived;
        await chatExtrasApi.archive(chat.id, !archived);
        if (activeChat?.id === chat.id) setActiveChat(null as any);
        addToast(archived ? "Unarchived" : "Archived", archived ? "Chat is back in your list." : "Chat moved to Archived.");
      } else if (action === "clear") {
        if (!window.confirm("Clear all messages in this chat? Media will be removed from the conversation.")) return;
        await messagesApi.clearChat(chat.id);
        if (activeChat?.id === chat.id) selectChat(chat);
        addToast("Cleared", "Chat history was cleared.");
      } else if (action === "delete") {
        if (!window.confirm("Delete this chat? This cannot be undone.")) return;
        await chatsApi.deleteChat(chat.id);
        if (activeChat?.id === chat.id) setActiveChat(null as any);
        addToast("Deleted", "Chat was deleted.");
      }
      loadChats();
    } catch (err: any) {
      addToast("Action failed", err?.message || "Could not complete the action. Try again.");
    }
  }, [user, activeChat, selectChat, setActiveChat, loadChats, addToast]);

  const [groupCall, setGroupCall] = useState<{ chatId: string; chatName: string; type: "voice" | "video" } | null>(null);
  const [groupInvite, setGroupInvite] = useState<{ chatId: string; chatName: string; type: "voice" | "video"; username?: string } | null>(null);
  groupCallRef.current = groupCall;
  chatsRef.current = chats;
  const handleOpenCall = useCallback((type: "voice" | "video") => {
    if (!activeChat) return;
    // Call start happens inside a tap: unlock WebAudio now so the remote
    // stream is audible the moment it arrives (Android autoplay policy).
    unlockCallAudio();
    if (activeChat.isGroup) {
      setGroupCall({ chatId: activeChat.id, chatName: activeChat.name || "Group call", type });
      return;
    }
    const other = activeChat.members.find((m) => m.id !== user?.id);
    setCallState({
      type,
      incoming: false,
      chatId: activeChat.id,
      calleeId: other?.id,
      calleeAvatar: other?.avatar || null,
    });
  }, [activeChat, user]);

  // Callee answered: stop the incoming ringtone but keep the call UI open.
  const handleCallAnswered = useCallback(() => {
    setCallState((prev) => (prev ? { ...prev, incoming: false } : prev));
  }, []);

  // Dashboard-initiated call: find (or create) the 1:1 chat, then ring.
  const handleStartCall = useCallback(async (targetUserId: string, type: "voice" | "video") => {
    unlockCallAudio();
    try {
      let target = chatsRef.current.find((c: any) => !c.isGroup && (c.members || []).some((m: any) => m.id === targetUserId)) as any;
      if (!target) {
        target = await createChat(targetUserId);
      }
      const other = (target.members || []).find((m: any) => m.id !== user?.id) || { id: targetUserId, avatar: null };
      setCallState({
        type,
        incoming: false,
        chatId: target.id,
        calleeId: other.id,
        calleeAvatar: other.avatar || null,
      });
    } catch (err: any) {
      addToast("Could not start call", err?.message || "Try again from the chat.");
    }
  }, [createChat, user, addToast]);

  const handleNavChange = useCallback((tab: Destination) => {
    setActiveNav(tab);
    setContextView(null);
    setActiveChannel(null);
    if (tab !== "chats") setActiveChat(null);
  }, []);

  const openManageBusiness = useCallback(() => {
    setShowDiscover(false);
    setActiveNav("you");
    setManageSignal((s) => ({ view: "business", nonce: (s?.nonce || 0) + 1 }));
  }, []);

  const handleAIChatStart = useCallback((msg?: string, contextLabel?: string) => {
    setAiInitialMessage(msg);
    setAiContextLabel(contextLabel);
    setShowAIChat(true);
  }, []);

  const handleAIBack = useCallback(() => {
    setShowAIChat(false);
    setAiContextLabel(undefined);
  }, []);

  const handleUpdateGroup = useCallback(async (data: { name?: string; description?: string; onlyAdminsSend?: boolean; onlyAdminsEdit?: boolean }) => {
    if (!activeChat) return;
    await updateGroup(activeChat.id, data);
  }, [activeChat, updateGroup]);

  const handleUpdateMemberRole = useCallback(async (userId: string, role: string) => {
    if (!activeChat) return;
    await updateMemberRole(activeChat.id, userId, role);
  }, [activeChat, updateMemberRole]);

  const handleAddMembers = useCallback(async (userIds: string[]) => {
    if (!activeChat) return;
    await addMembers(activeChat.id, userIds);
  }, [activeChat, addMembers]);

  const handleRemoveMember = useCallback(async (userId: string) => {
    if (!activeChat) return;
    await removeMember(activeChat.id, userId);
  }, [activeChat, removeMember]);

  const handleLeaveGroup = useCallback(async () => {
    if (!activeChat) return;
    await leaveGroup(activeChat.id);
    setShowGroupInfo(false);
  }, [activeChat, leaveGroup]);

  const handleDeleteGroup = useCallback(async () => {
    if (!activeChat) return;
    await deleteGroup(activeChat.id);
    setShowGroupInfo(false);
  }, [activeChat, deleteGroup]);

  const handleCreateBroadcast = useCallback(async (name: string, memberIds: string[]) => {
    try {
      await broadcastApi.create({ name, memberIds });
      loadBroadcastLists();
      setShowNewBroadcast(false);
    } catch (err) {
      console.error("Failed to create broadcast:", err);
    }
  }, [loadBroadcastLists]);

  const handleStatusReply = useCallback(async (
    statusUserId: string,
    statusUsername?: string,
    statusId?: string,
    text?: string,
    preview?: string
  ) => {
    try {
      const chat = await createChat(statusUserId);
      selectChat(chat);
      setActiveNav("chats");
      if (text?.trim()) {
        // WhatsApp-style: the reply text is the message body; the status
        // itself travels as a quoted snapshot (quotedStatusId) so the
        // recipient sees the actual status media/text under the reply.
        const sent = await messagesApi.send(chat.id, {
          text: text.trim(),
          ...(statusId ? { quotedStatusId: statusId } : {}),
        });
        addMessage(sent);
      }
    } catch {
      addToast("Reply not sent", `Could not send your reply${statusUsername ? ` to ${statusUsername}` : ""}. Try again from the chat.`);
    }
  }, [createChat, selectChat, addMessage, addToast]);

  const handleBack = useCallback(() => {
    setShowGroupInfo(false);
    setActiveChat(null as any);
  }, [setActiveChat]);

  // Phone back navigation (edge swipe + Android system button): close the
  // topmost layer first, leave the conversation last. Never touches calls.
  const handleMobileBack = useCallback(() => {
    if (activeGuide) { handleGuideClose(); return; }
    if (forwardMessage) { setForwardMessage(null); return; }
    if (viewProfile) { setViewProfile(null); return; }
    if (showNewChat) { setShowNewChat(false); return; }
    if (showNewBroadcast) { setShowNewBroadcast(false); return; }
    if (showGhost) { setShowGhost(false); return; }
    if (showOrders) { setShowOrders(false); return; }
    if (showDiscover) { setShowDiscover(false); return; }
    if (showFolderModal) { setShowFolderModal(false); return; }
    if (showGroupInfo) { setShowGroupInfo(false); return; }
    if (activeChannel) { setActiveChannel(null); return; }
    if (showAIChat) { setShowAIChat(false); return; }
    if (showSaved) { setShowSaved(false); return; }
    handleBack();
  }, [activeGuide, forwardMessage, viewProfile, showNewChat, showNewBroadcast,
    showGhost, showOrders, showDiscover, showFolderModal, showGroupInfo, activeChannel, showAIChat,
    showSaved, handleBack, handleGuideClose]);

  useHardwareBack(isMobile ? handleMobileBack : undefined);

  const folderChatIds = activeFolder
    ? new Set(folders.find(f => f.id === activeFolder)?.chats?.map((c: any) => c.chatId) || [])
    : null;
  const displayChats = folderChatIds ? chats.filter(c => folderChatIds.has(c.id)) : chats;

  const groupInfoNode = showGroupInfo && activeChat && activeChat.isGroup ? (
    <GroupInfoPanel
      chat={activeChat}
      users={users}
      onUpdateGroup={handleUpdateGroup}
      onAddMembers={handleAddMembers}
      onRemoveMember={handleRemoveMember}
      onUpdateMemberRole={handleUpdateMemberRole}
      onLeaveGroup={handleLeaveGroup}
      onDeleteGroup={handleDeleteGroup}
      onClose={() => setShowGroupInfo(false)}
      onRefreshChat={(chat) => { selectChat(chat); loadChats(); }}
    />
  ) : null;

  const channelNode = activeChannel ? (
    <div className="flex-1 h-full">
      <Suspense fallback={<PanelLoader />}>
        <ChannelView channel={activeChannel} onBack={() => setActiveChannel(null)} />
      </Suspense>
    </div>
  ) : null;

  const aiNode = showAIChat ? (
    <div className="flex-1 h-full">
      <Suspense fallback={<PanelLoader />}>
        <AIChatWindow
          initialMessage={aiInitialMessage}
          contextLabel={aiContextLabel}
          onBack={handleAIBack}
        />
      </Suspense>
    </div>
  ) : null;

  const conversationNode = activeChat ? (
    <ChatWindow
      chat={activeChat}
      messages={messages}
      onAddMessage={addMessage}
      onAddOptimisticMessage={addOptimisticMessage}
      onFailOptimisticMessage={failOptimisticMessage}
      onRemoveMessage={removeMessage}
      statusGroups={statusGroups}
      onStatusReply={handleStatusReply}
      onStatusesViewed={loadStatusGroups}
      onUpdateMessage={updateMessage}
      onUpdateReaction={updateMessageReaction}
      onOpenCall={handleOpenCall}
      onUpdateRead={updateMessageRead}
      onOpenGroupInfo={() => setShowGroupInfo(true)}
      onOpenProfile={(u) => setViewProfile(u)}
      onForward={(m) => setForwardMessage(m)}
      onChatUpdate={(chat) => selectChat(chat)}
      onBack={handleBack}
      onClose={() => setActiveChat(null)}
      onChatDeleted={(chatId) => removeChatFromState(chatId)}
      inquiryDraft={inquiryDraft && activeChat && inquiryDraft.chatId === activeChat.id ? inquiryDraft.text : null}
      txContext={txContext && activeChat && txContext.chatId === activeChat.id ? txContext.context : null}
      onViewTransaction={(ctx) => {
        const view = ctx.kind === "order" ? "orders" : "bookings";
        const id = (ctx.item as { id: string }).id;
        setTxViewSignal((s) => ({ view, id, nonce: (s?.nonce || 0) + 1 }));
        setActiveNav("you");
      }}
    />
  ) : null;

  const overlays = (
    <>
      {showNewChat && (
        <NewChatModal
          users={users}
          onSelect={handleSelectUser}
          onCreateGroup={handleCreateGroup}
          onClose={() => setShowNewChat(false)}
        />
      )}

      {showGhost && (
        <GhostChat
          initialRoomId={ghostRoom?.roomId}
          initialCode={ghostRoom?.code}
          initialView={ghostRoom ? "ghost" : ghostInitialView}
          onClose={() => setShowGhost(false)}
        />
      )}

      {showNewBroadcast && (
        <NewBroadcastModal
          users={users}
          onCreate={handleCreateBroadcast}
          onClose={() => setShowNewBroadcast(false)}
        />
      )}

      {groupInvite && !groupCall && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-ink-900 border border-white/10 shadow-glow-soft px-4 py-3 flex items-center gap-3">
          <span className="relative flex-shrink-0">
            <span className="w-10 h-10 rounded-full bg-gradient-to-br from-brand-500 to-accent-violet flex items-center justify-center text-white font-bold">
              {(groupInvite.username || "G").charAt(0).toUpperCase()}
            </span>
            <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-ink-950 animate-pulse" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-white text-sm font-medium truncate">Incoming group {groupInvite.type} call</p>
            <p className="text-white/40 text-xs truncate">{groupInvite.username ? `${groupInvite.username} started · ` : ""}{groupInvite.chatName}</p>
          </div>
          <button
            onClick={() => {
              const chat = chats.find((c) => c.id === groupInvite.chatId);
              if (chat) {
                selectChat(chat);
                setActiveNav("chats");
              }
              setGroupCall({ chatId: groupInvite.chatId, chatName: groupInvite.chatName, type: groupInvite.type });
              setGroupInvite(null);
              clearCallNotification();
            }}
            className="px-4 py-2 rounded-full bg-emerald-500 text-white text-xs font-semibold hover:bg-emerald-600 active:scale-95 transition-all flex-shrink-0"
          >
            Join
          </button>
          <button
            onClick={() => { setGroupInvite(null); clearCallNotification(); }}
            aria-label="Dismiss group call invite"
            className="text-white/40 hover:text-white text-xs px-1 flex-shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}
      {callState && (
        <VideoCall
          chatId={callState.chatId}
          calleeId={callState.calleeId}
          calleeAvatar={callState.calleeAvatar}
          type={callState.type}
          incoming={callState.incoming}
          callerId={callState.callerId}
          callerName={callState.callerName}
          callerAvatar={callState.callerAvatar}
          signalData={callState.signalData}
          onAnswered={handleCallAnswered}
          onClose={() => { setCallState(null); clearCallNotification(); setCallRefreshKey((k) => k + 1); }}
        />
      )}

      {groupCall && (
        <GroupCallScreen
          chatId={groupCall.chatId}
          chatName={groupCall.chatName}
          type={groupCall.type}
          members={(chats.find((c) => c.id === groupCall.chatId)?.members || []).map((m) => ({ id: m.id, username: m.username, avatar: (m as any).avatar || null }))}
          onClose={() => { setGroupCall(null); clearCallNotification(); setCallRefreshKey((k) => k + 1); }}
        />
      )}

      {viewProfile && (
        <UserProfileModal
          user={viewProfile}
          onClose={() => setViewProfile(null)}
          chatId={chats.find(c => !c.isGroup && c.members.some(m => m.id === viewProfile.id))?.id ?? null}
          onMessage={(u) => { handleSelectUser(u); }}
          onAudioCall={() => {
            const chat = chats.find(c => !c.isGroup && c.members.some(m => m.id === viewProfile.id));
            if (chat) {
              selectChat(chat);
              setActiveNav("chats");
            }
            setViewProfile(null);
          }}
          onVideoCall={() => {
            const chat = chats.find(c => !c.isGroup && c.members.some(m => m.id === viewProfile.id));
            if (chat) {
              selectChat(chat);
              setActiveNav("chats");
            }
            setViewProfile(null);
          }}
          onViewChannel={(ch) => { setActiveChannel(ch); setActiveNav("spaces"); }}
        />
      )}

      {forwardMessage && (
        <ForwardModal
          messageId={forwardMessage.id}
          onClose={() => setForwardMessage(null)}
        />
      )}

      {showFolderModal && (
        <ChatFolderModal
          chats={chats}
          currentUserId={user?.id || ""}
          onFolderChange={() => { loadFolders(); }}
          onClose={() => setShowFolderModal(false)}
        />
      )}

      {showDiscover && (
        <BusinessDiscovery
          onClose={() => setShowDiscover(false)}
          onChat={(owner) => { setShowDiscover(false); handleSelectUser(owner as User); }}
          onChatWithItem={(owner, itemName) => openChatWithItem(owner, itemName)}
          viewerId={user?.id}
          onManage={openManageBusiness}
        />
      )}

      {showOrders && (
        <OrdersView
          layout="overlay"
          onBack={() => setShowOrders(false)}
          onChat={openChatFromOrders}
        />
      )}

      <ReminderNotifier />
    </>
  );

  if (loading) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-gray-950 gap-4">
        <Logo size="lg" />
        <span className="text-white text-2xl font-semibold tracking-tight">Flopram</span>
        <div className="flex gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-bounce" />
          <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-bounce [animation-delay:150ms]" />
          <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-bounce [animation-delay:300ms]" />
        </div>
      </div>
    );
  }

  // Big update: native setup + one-time guides
  if (showOnboardingWizard) {
    return (
      <div className="h-full bg-gray-950">
        <OnboardingWizard onDone={() => setShowOnboardingWizard(false)} />
      </div>
    );
  }

  if (isMobile) {
    return (
      <div className="h-full flex flex-col bg-gray-950">
      <FlopramShell
        user={user}
        chats={displayChats}
        users={users}
        activeChat={activeChat}
        activeChannel={activeChannel}
        showAIChat={showAIChat}
        aiInitialMessage={aiInitialMessage}
        showSaved={showSaved}
        typingUsers={typingUsers}
        statusGroups={statusGroups}
        broadcastLists={broadcastLists}
        folders={folders}
        activeFolder={activeFolder}
        callRefreshKey={callRefreshKey}
        onSelectChat={handleSelectChat}
        onChatAction={handleChatAction}
        onBack={handleMobileBack}
        onSelectUser={handleSelectUser}
        onNewChat={() => setShowNewChat(true)}
        onNewBroadcast={() => setShowNewBroadcast(true)}
        onOpenSaved={() => setShowSaved(true)}
        onOpenFolders={() => setShowFolderModal(true)}
        onOpenDiscover={() => setShowDiscover(true)}
        onOpenOrders={() => setShowOrders(true)}
        settingsSignal={manageSignal}
        onOpenChat={(u) => handleSelectUser(u as User)}
        onSelectFolder={(id) => setActiveFolder(id)}
        onReplyToStatus={handleStatusReply}
        onStatusesViewed={loadStatusGroups}
        onOpenGhost={(roomId, code) => { setGhostRoom(roomId ? { roomId, code } : null); setGhostInitialView("ghost"); setShowGhost(true); }}
        onOpenChambers={() => { setGhostRoom(null); setGhostInitialView("chambers"); setShowGhost(true); }}
        onAIChatStart={handleAIChatStart}
        onAIBack={handleAIBack}
        onStartCall={handleStartCall}
        onSelectChannel={(ch) => setActiveChannel(ch)}
        onSavedBack={() => setShowSaved(false)}
        conversation={conversationNode}
        channelNode={channelNode}
        aiNode={aiNode}
        detailsNode={groupInfoNode}
      />
      {overlays}
      {activeGuide && <FeatureGuideModal featureId={activeGuide} onClose={handleGuideClose} />}
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-gray-950">
      <div className={`${activeChat ? "hidden md:flex" : "flex"} items-center gap-2.5 px-3 md:px-4 py-2 bg-gray-900 border-b border-gray-800 flex-shrink-0 sticky top-0 z-20`}>
        <Logo size="sm" />
        <div className="ml-auto flex items-center gap-2">
          <GhostModeButton onOpen={(roomId, code) => { setGhostRoom(roomId ? { roomId, code } : null); setGhostInitialView("ghost"); setShowGhost(true); }} />
          <GlobalSearch onSelectChat={handleSelectChat} chats={chats} />
        </div>
      </div>

      <div className="flex flex-1 min-h-0 relative">
      <NavigationSidebar
        activeTab={activeNav}
        onTabChange={handleNavChange}
        onOpenCalls={() => setContextView("calls")}
        onOpenAssistant={() => setContextView("assistant")}
        activeContext={contextView}
      />

      {showAdmin && adminVerified ? (
        <div className="flex-1 h-full">
          <Suspense fallback={<PanelLoader />}>
            <AdminPanel />
          </Suspense>
        </div>
      ) : (<>

      {/* Mobile: show either panels or chat, not both */}
      {/* Desktop: show both side by side */}

      {/* Panels (hidden on mobile when chat is active) */}
      <div className={`${activeChat || activeNav === "home" ? "hidden md:flex" : "flex"} flex-col flex-1 md:flex-none md:w-auto min-w-0 min-h-0`}>
        {contextView ? (
          <div className="w-full md:w-[320px] h-full flex flex-col min-h-0">
            <div className="flex-shrink-0 px-3 pt-3">
              <button
                onClick={() => setContextView(null)}
                className="flex items-center gap-1.5 text-sm font-semibold text-gray-300 hover:text-white min-h-[36px]"
              >
                ← Back
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <Suspense fallback={<PanelLoader />}>
                {contextView === "calls" && <CallsPanel refreshKey={callRefreshKey} onStartCall={handleStartCall} />}
                {contextView === "assistant" && !showAIChat && (
                  <AIPanel onChatStart={handleAIChatStart} chats={chats} currentUserId={user?.id} onOpenChat={handleSelectChat} />
                )}
                {contextView === "assistant" && showAIChat && (
                  <AIChatWindow
                    initialMessage={aiInitialMessage}
                    contextLabel={aiContextLabel}
                    onBack={handleAIBack}
                  />
                )}
              </Suspense>
            </div>
          </div>
        ) : (activeNav === "home" || activeNav === "chats") && showSaved ? (
          <div className="w-full md:w-[320px] h-full">
            <SavedMessagesPanel onBack={() => setShowSaved(false)} onOpenChat={() => {}} />
          </div>
        ) : (activeNav === "home" || activeNav === "chats") && (
          <div className="w-full md:w-[320px] h-full">
            <ConversationList
              chats={displayChats}
              users={users}
              activeChat={activeChat}
              onSelectChat={handleSelectChat}
              onSelectUser={handleSelectUser}
              onNewChat={() => setShowNewChat(true)}
              onOpenGhost={(roomId, code) => { setGhostRoom(roomId ? { roomId, code } : null); setGhostInitialView("ghost"); setShowGhost(true); }}
              onOpenChambers={() => { setGhostRoom(null); setGhostInitialView("chambers"); setShowGhost(true); }}
              onNewBroadcast={() => setShowNewBroadcast(true)}
              onOpenSaved={() => setShowSaved(true)}
              onOpenFolders={() => setShowFolderModal(true)}
              folders={folders}
              activeFolder={activeFolder}
              onSelectFolder={(id) => setActiveFolder(id)}
              typingUsers={typingUsers}
              statusGroups={statusGroups}
              broadcastLists={broadcastLists}
              onReplyToStatus={handleStatusReply}
              onStatusesViewed={loadStatusGroups}
            />
          </div>
        )}
        <Suspense fallback={<PanelLoader />}>
          {activeNav === "spaces" && <div className="flex-1 min-h-0"><CommunitiesPanel users={users} onSelectChat={handleSelectChat} /></div>}
          {activeNav === "channels" && <div className="flex-1 min-h-0"><ChannelsPanel users={users} onSelectChannel={(ch) => setActiveChannel(ch)} /></div>}
          {activeNav === "updates" && <div className="flex-1 min-h-0"><StatusPanel chats={chats} onReplyToStatus={handleStatusReply} /></div>}
          {activeNav === "you" && <div className="flex-1 min-h-0"><SettingsPanel initialView={manageSignal?.view} txSignal={txViewSignal} onOpenChat={(u) => handleSelectUser(u as User)} /></div>}
        </Suspense>
      </div>

      {/* Chat/Channel/AI content (hidden on mobile when no chat is active) */}
      <div className={`${activeChat || activeChannel || (contextView === "assistant" && showAIChat) || activeNav === "home" ? "flex items-stretch" : "hidden md:flex md:items-stretch"} flex-1 h-full min-h-0 min-w-0 flex-col overflow-hidden`}>
        {activeChannel ? (
          <div className="flex-1 h-full">
            <Suspense fallback={<PanelLoader />}>
              <ChannelView channel={activeChannel} onBack={() => setActiveChannel(null)} />
            </Suspense>
          </div>
        ) : contextView === "assistant" && showAIChat ? (
          <div className="flex-1 h-full">
            <Suspense fallback={<PanelLoader />}>
              <AIChatWindow
                initialMessage={aiInitialMessage}
                contextLabel={aiContextLabel}
                onBack={handleAIBack}
              />
            </Suspense>
          </div>
        ) : activeChat ? (
          <div className="flex-1 h-full flex">
            <div className="flex-1">
              {conversationNode}
            </div>
            {groupInfoNode}
          </div>
        ) : activeNav === "home" ? (
          <div className="flex-1 h-full min-h-0 overflow-hidden">
            <HomeView
              user={user}
              chats={displayChats}
              statusGroups={statusGroups}
              onSelectChat={handleSelectChat}
              onNewChat={() => setShowNewChat(true)}
              onOpenAssistant={() => setContextView("assistant")}
              onOpenCalls={() => setContextView("calls")}
              onOpenSaved={() => { setActiveNav("chats"); setShowSaved(true); }}
              onOpenChannels={() => setActiveNav("channels")}
              onOpenUpdates={() => setActiveNav("updates")}
              onOpenDiscover={() => setShowDiscover(true)}
            />
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center bg-gray-950 h-full">
            <div className="text-center">
              <div className="w-20 h-20 mx-auto mb-4 rounded-full bg-green-600/10 flex items-center justify-center">
                <MessageCircle className="w-10 h-10 text-green-600/50" />
              </div>
              <h2 className="text-xl font-medium text-gray-300 mb-2">Flopram for Desktop</h2>
              <p className="text-gray-500 text-sm max-w-xs mx-auto">
                Send and receive messages. Select a chat to start messaging.
              </p>
              <div className="flex items-center justify-center gap-2 mt-4">
                <button
                  onClick={() => setContextView("assistant")}
                  className="px-4 min-h-[36px] rounded-full bg-white/[0.06] border border-white/10 text-sm font-semibold text-white/80 hover:text-white hover:bg-white/10 transition-all"
                >
                  Assistant
                </button>
                <button
                  onClick={() => setContextView("calls")}
                  className="px-4 min-h-[36px] rounded-full bg-white/[0.06] border border-white/10 text-sm font-semibold text-white/80 hover:text-white hover:bg-white/10 transition-all"
                >
                  Calls
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      </>)}
      </div>

      {overlays}
      {activeGuide && <FeatureGuideModal featureId={activeGuide} onClose={handleGuideClose} />}
    </div>
  );
}
