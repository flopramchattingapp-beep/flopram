"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { Chat, Message, User, StatusGroup } from "@/lib/types";
import { businessNameOf } from "@/lib/business";
import { useAuth } from "@/hooks/useAuth";
import { useSocket } from "@/hooks/useSocket";
import {
  authApi,
  launchApi,
  messagesApi,
  chatsApi,
  aiSmartApi,
  chatExtrasApi,
} from "@/lib/api";
import { getNotifPrefs, playOutgoingPing } from "@/lib/notifPrefs";
import { enqueueOutbox, readOutbox } from "@/lib/outbox";
import { getSocket } from "@/lib/socket";
import {
  Bell,
  Smile as MoodIcon,
  Ghost,
  Folder,
  Sparkles,
  Pencil,
  Search,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  ArrowLeft,
  Pin,
  File,
  Repeat,
  MoreVertical,
  X,
  User as UserIcon,
  Phone,
  Video,
  Info,
  Lock,
  LockOpen,
  ListPlus,
  Download,
  Check,
  Plus,
  Timer,
  Ban,
  HelpCircle,
  Image as ImageIcon,
  MessageCircle,
  BookOpen,
  PartyPopper,
  Smile,
  Crosshair,
  Heart,
  Gamepad2,
  Clapperboard,
  Coffee,
} from "lucide-react";
import { useDeviceContext } from "@/context/DeviceContext";
import GhostChat from "./GhostChat";
import MessageBubble from "./MessageBubble";
import MessageInput from "./MessageInput";
import {
  ensureChatKey,
  encryptMessage,
  decryptMessage,
  isEncryptionEnabled,
  setEncryptionEnabled,
  getChatKey,
} from "@/lib/crypto";
import BranchPanel from "./BranchPanel";
import TemporalZone from "./TemporalZone";
import WallpaperPicker, { WallpaperArt } from "./WallpaperPicker";
import EphemeralZoneOverlay from "./EphemeralZoneOverlay";
import InterruptibilityRadar from "./InterruptibilityRadar";
import { featuresApi, ephemeralApi } from "@/lib/api";
import Tooltip from "./ui/Tooltip";
import UserProfileModal from "./UserProfileModal";
import ChatHeader from "./ChatHeader";
import TransactionContextCard from "./TransactionContextCard";
import MediaViewer from "./MediaViewer";
import type { TransactionContext } from "@/lib/types";
import StatusViewer from "./StatusViewer";
import { useToast } from "./ToastProvider";

// Outbox bubbles restored once per app session (messages state survives
// chat switches, so a remount must not duplicate them).
const restoredOutboxIds = new Set<string>();

interface ChatWindowProps {
  chat: Chat;
  messages: Message[];
  onAddMessage: (message: Message) => void;
  onAddOptimisticMessage: (message: Message) => void;
  onUpdateMessage: (message: Message) => void;
  onUpdateReaction: (message: Message) => void;
  onOpenCall: (type: "voice" | "video") => void;
  onUpdateRead: (chatId: string, messageIds: string[], userId?: string) => void;
  onOpenGroupInfo: () => void;
  onOpenProfile?: (user: User) => void;
  onForward?: (message: Message) => void;
  onChatUpdate?: (chat: Chat) => void;
  onBack?: () => void;
  onClose?: () => void;
  onFailOptimisticMessage?: (messageId: string) => void;
  onRemoveMessage?: (messageId: string) => void;
  statusGroups?: StatusGroup[];
  onStatusReply?: (
    statusUserId: string,
    statusUsername: string,
    statusId?: string,
    text?: string,
    preview?: string
  ) => void;
  onStatusesViewed?: () => void;
  /** One-shot editable inquiry draft (e.g. from a catalog item). Applied
   *  to the composer once; ordinary typing/sending afterwards is untouched. */
  inquiryDraft?: string | null;
  /** Live transaction projection for this conversation (Stage 15). Absent
   *  leaves the chat UI byte-identical to an ordinary conversation. */
  txContext?: TransactionContext | null;
  /** Navigate to the existing order/booking detail for the context. */
  onViewTransaction?: (context: TransactionContext) => void;
}

export default function ChatWindow({
  chat,
  messages,
  onAddMessage,
  onAddOptimisticMessage,
  onUpdateMessage,
  onUpdateReaction,
  onOpenCall,
  onUpdateRead,
  onOpenGroupInfo,
  onOpenProfile,
  onForward,
  onChatUpdate,
  onBack,
  onClose,
  onFailOptimisticMessage,
  onRemoveMessage,
  statusGroups = [],
  onStatusReply,
  onStatusesViewed,
  inquiryDraft,
  txContext = null,
  onViewTransaction,
}: ChatWindowProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const [sockConnected, setSockConnected] = useState(true);
  const pendingPayloads = useRef<Record<string, any>>({});
  const { os, type, isMobile, isApple } = useDeviceContext();
  const [typingUsers, setTypingUsers] = useState<Map<string, string>>(
    new Map(),
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Message[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const [starredIds, setStarredIds] = useState<Set<string>>(new Set());
  const [encryptionOn, setEncryptionOn] = useState(false);
  const [decryptedTexts, setDecryptedTexts] = useState<Record<string, string>>(
    {},
  );
  const [showChatMenu, setShowChatMenu] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [mediaViewer, setMediaViewer] = useState<{ src: string; type: "image" | "video"; alt?: string } | null>(null);
  const [searchResultIndex, setSearchResultIndex] = useState(-1);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [contactMuted, setContactMuted] = useState(false);
  const [showBranch, setShowBranch] = useState<string | null>(null);
  const [showTemporalZone, setShowTemporalZone] = useState(false);
  const [showWallpaper, setShowWallpaper] = useState(false);
  const [savingWallpaper, setSavingWallpaper] = useState(false);
  const [showEphemeral, setShowEphemeral] = useState(false);
  const [nudgeTokens, setNudgeTokens] = useState<number | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showListMenu, setShowListMenu] = useState(false);
  const [foldersCache, setFoldersCache] = useState<any[]>([]);
  const [blockedIds, setBlockedIds] = useState<Set<string>>(() => {
    try {
      return new Set(
        JSON.parse(((user as any)?.blockedUsers as string) || "[]"),
      );
    } catch {
      return new Set();
    }
  });
  const [smartReplies, setSmartReplies] = useState<string[]>([]);
  const [mood, setMood] = useState<string | null>(chat.mood || null);
  const [showMoodMenu, setShowMoodMenu] = useState(false);
  const [showGhost, setShowGhost] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const chatMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = (e: Event) => {
      if (
        chatMenuRef.current &&
        !chatMenuRef.current.contains(e.target as Node)
      )
        setShowChatMenu(false);
    };
    if (showChatMenu) {
      document.addEventListener("mousedown", h);
      document.addEventListener("touchstart", h);
    }
    return () => {
      document.removeEventListener("mousedown", h);
      document.removeEventListener("touchstart", h);
    };
  }, [showChatMenu]);

  useEffect(() => {
    featuresApi
      .getNudgeTokens()
      .then((d) => setNudgeTokens(d.nudgeTokens))
      .catch(() => {});
  }, []);

  const handleNudge = async (recipientId: string) => {
    if (!user) return;
    try {
      const result = await featuresApi.sendNudge(recipientId, chat.id);
      setNudgeTokens(result.tokensRemaining);
    } catch (err: any) {
      alert(err?.message || "Failed to nudge");
    }
  };
  const handleSave = async (messageId: string) => {
    try {
      const result = await launchApi.toggleSaved(messageId);
      setSavedIds((prev) => {
        const next = new Set(prev);
        if (result.saved) next.add(messageId);
        else next.delete(messageId);
        return next;
      });
    } catch {}
  };
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const handleTranslate = async (messageId: string) => {
    if (translations[messageId]) {
      setTranslations((prev) => {
        const next = { ...prev };
        delete next[messageId];
        return next;
      });
      return;
    }
    const msg = messages.find((m) => m.id === messageId);
    if (!msg?.text) return;
    try {
      const result = await launchApi.translate(msg.text, "English");
      if (result?.translated) setTranslations((prev) => ({ ...prev, [messageId]: result.translated }));
    } catch (err: any) {
      if (err?.upgrade) {
        addToast("Premium feature", "Message translation needs Flopram Premium — see Settings → Subscription.");
      } else {
        addToast("Translation failed", err?.message || "Could not translate right now.");
      }
    }
  };
  const handleClearTranslation = (messageId: string) => {
    setTranslations((prev) => {
      const next = { ...prev };
      delete next[messageId];
      return next;
    });
  };
  const handleSelfDestruct = async (messageId: string) => {
    const h = prompt("Self-destruct after how many hours?", "1");
    if (!h || isNaN(Number(h))) return;
    try {
      await launchApi.setSelfDestruct(messageId, Number(h));
      alert(`Message will self-destruct in ${h} hours`);
    } catch {}
  };

  const {
    joinChat,
    sendMessage,
    sendMessageAck,
    emitTyping,
    emitStopTyping,
    emitReadMessages,
    emitDeleteMessage,
    emitPinMessage,
  } = useSocket({
    onMessage: (message) => {
      if (message.chatId === chat.id) onAddMessage(message);
    },
    onTyping: (data) => {
      if (data.chatId === chat.id && data.userId !== user?.id) {
        setTypingUsers((prev) =>
          new Map(prev).set(data.userId, data.username || "Someone"),
        );
      }
    },
    onStopTyping: (data) => {
      if (data.chatId === chat.id) {
        setTypingUsers((prev) => {
          const n = new Map(prev);
          n.delete(data.userId);
          return n;
        });
      }
    },
    onMessageDeleted: (data) => {
      if (data.chatId !== chat.id) return;
      // Per-user hide ("Delete for Me"): remove only from this user's UI.
      // Global deletions still become the room-wide tombstone.
      if (data.hiddenForMe) {
        onRemoveMessage?.(data.messageId);
      } else {
        onUpdateMessage(data.message);
      }
    },
    onMessageError: (data) => {
      if (data.chatId && data.chatId !== chat.id) return;
      addToast("Message not delivered", data.error || "Failed to send message");
      failNewestPending();
    },
  });

  const failNewestPending = () => {
    const ids = Object.keys(pendingPayloads.current);
    const last = ids[ids.length - 1];
    if (last) {
      delete pendingPayloads.current[last];
      onFailOptimisticMessage?.(last);
    }
  };

  useEffect(() => {
    setEncryptionOn(isEncryptionEnabled(chat.id));
    setDecryptedTexts({});
  }, [chat.id]);

  useEffect(() => {
    joinChat(chat.id);
    const unreadIds = messages
      .filter((m) => {
        const readBy = JSON.parse(m.readBy || "[]");
        return m.senderId !== user?.id && !readBy.includes(user?.id);
      })
      .map((m) => m.id);
    if (unreadIds.length > 0) {
      // Real authenticated reader id: after this local append the unread
      // filter above no longer matches, so re-opening the chat does not
      // re-emit "read-messages" for messages already marked.
      emitReadMessages(chat.id, unreadIds);
      onUpdateRead(chat.id, unreadIds, user?.id);
    }
    messagesApi
      .list(chat.id)
      .then((msgs: any[]) => {
        const ids = new Set<string>();
        msgs.forEach((m: any) => {
          if (m._count?.starredBy > 0) ids.add(m.id);
        });
        setStarredIds(ids);
      })
      .catch(() => {});
  }, [chat.id]);

  useEffect(() => {
    if (!showScrollDown)
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, typingUsers]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    setShowScrollDown(!nearBottom);
  };

  useEffect(() => {
    if (!encryptionOn) return;
    const decryptAll = async () => {
      const key = getChatKey(chat.id);
      if (!key) return;
      const updates: Record<string, string> = {};
      for (const msg of messages) {
        if (
          msg.type === "text" &&
          msg.text &&
          !decryptedTexts[msg.id] &&
          !msg._sending
        ) {
          try {
            const dec = await decryptMessage(msg.text, key);
            if (dec !== "[encrypted message]") updates[msg.id] = dec;
          } catch {}
        }
      }
      if (Object.keys(updates).length > 0)
        setDecryptedTexts((prev) => ({ ...prev, ...updates }));
    };
    decryptAll();
  }, [messages, encryptionOn, chat.id]);

  const toggleEncryption = async () => {
    // The existing AES-GCM helper uses a per-browser localStorage key. It is
    // not shared with recipient devices and therefore is not E2EE. Keep the
    // legacy opt-in readable so old locally-encrypted messages can be viewed,
    // but do not let users enable a mode that can strand recipients' messages.
    if (!encryptionOn) {
      addToast(
        "Secure E2EE is not available yet",
        "The legacy encryption key is stored only on this device and is not shared with recipients. Do not use it for sensitive messages."
      );
      return;
    }
    setEncryptionOn(false);
    setEncryptionEnabled(chat.id, false);
    setDecryptedTexts({});
  };

  const [statusQueue, setStatusQueue] = useState<{ groups: StatusGroup[]; start: number } | null>(null);
  const otherStatusUser = !chat.isGroup ? chat.members.find((m) => m.id !== user?.id) : null;
  const unviewedStatusIds = new Set((statusGroups || []).filter((g) => !g.allViewed).map((g) => g.userId));
  const groupMemberHasUnviewed = chat.isGroup && chat.members.some((m) => m.id !== user?.id && unviewedStatusIds.has(m.id));
  const openStatusFor = (userId: string) => {
    const queue = (statusGroups || []).filter((g) => g.userId !== user?.id && !g.allViewed);
    const idx = queue.findIndex((g) => g.userId === userId);
    if (idx < 0) return false;
    setStatusQueue({ groups: queue, start: idx });
    return true;
  };
  const handleAvatarTap = () => {
    if (!chat.isGroup && otherStatusUser) {
      if (openStatusFor(otherStatusUser.id)) return;
    } else if (chat.isGroup) {
      const first = chat.members.find((m) => m.id !== user?.id && unviewedStatusIds.has(m.id));
      if (first && openStatusFor(first.id)) return;
    }
    if (chat.isGroup) onOpenGroupInfo();
    else setShowProfile(true);
  };

  const displayMessages = searchQuery ? searchResults : messages;

  useEffect(() => {
    const onVis = () => {};
    document.addEventListener("visibilitychange", onVis);
    const sock = getSocket();
    const onMood = (d: any) => {
      if (d.chatId === chat.id) setMood(d.mood);
    };
    sock?.on("mood-sync", onMood);
    return () => {
      sock?.off("mood-sync", onMood);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [chat.id]);

  useEffect(() => {
    const sock = getSocket();
    if (!sock) {
      setSockConnected(false);
      return;
    }
    setSockConnected(sock.connected);
    const onConnect = () => setSockConnected(true);
    const onDisconnect = () => setSockConnected(false);
    sock.on("connect", onConnect);
    sock.on("disconnect", onDisconnect);
    return () => {
      sock.off("connect", onConnect);
      sock.off("disconnect", onDisconnect);
    };
  }, [chat.id]);

  // NOTE: no keyboard spacer here. #app-root is already resized to the
  // visual viewport (see layout.tsx), so any extra bottom padding would
  // double-count the keyboard and crush the message list on Android.

  useEffect(() => {
    setSmartReplies([]);
    if (encryptionOn) return;
    const last = displayMessages[displayMessages.length - 1];
    if (!last || last.senderId === user?.id) return;
    const t = setTimeout(() => {
      aiSmartApi
        .suggest(
          displayMessages
            .slice(-6)
            .map((m: any) => ({
              senderName: m.sender?.username || "?",
              text: m.text || "",
            })),
        )
        .then((d: any) => setSmartReplies((d.suggestions || []).slice(0, 3)))
        .catch(() => {});
    }, 600);
    return () => clearTimeout(t);
  }, [displayMessages, encryptionOn]);

  const handleSendText = useCallback(
    async (text: string, opts?: { viewOnce?: boolean }) => {
      if (encryptionOn) {
        addToast(
          "Legacy local encryption is active",
          "Turn it off before sending. Its key is not shared with recipient devices and cannot protect a conversation end to end."
        );
        return;
      }
      const sendText = text;
      const viewOnce = !!opts?.viewOnce;
      const optimisticId = `optimistic-${Date.now()}-${Math.random()}`;
      const optimisticMessage: Message = {
        id: optimisticId,
        text: sendText,
        type: "text",
        fileUrl: null,
        fileName: null,
        fileSize: null,
        duration: null,
        reactions: null,
        senderId: user?.id || "",
        chatId: chat.id,
        sender: {
          id: user?.id || "",
          username: user?.username || "",
          avatar: user?.avatar || null,
        },
        readBy: "[]",
        createdAt: new Date().toISOString(),
        _sending: true,
        ...(viewOnce ? { viewOnce: true } : {}),
        ...(replyTo
          ? {
              replyToId: replyTo.id,
              replyTo: {
                id: replyTo.id,
                text: replyTo.text,
                sender: replyTo.sender,
              },
            }
          : {}),
      };
      onAddOptimisticMessage(optimisticMessage);
      // View-once text must go over REST (socket path has no viewOnce field).
      if (viewOnce) {
        const payload: any = { text: sendText, viewOnce: true };
        if (replyTo) {
          payload.replyToId = replyTo.id;
          setReplyTo(null);
        }
        try {
          const viaRest = await messagesApi.send(chat.id, payload);
          onAddMessage(viaRest);
          if (getNotifPrefs().outgoingSound) playOutgoingPing();
        } catch {
          onFailOptimisticMessage?.(optimisticId);
          addToast("Message not delivered", "Failed to send view-once message");
        }
        return;
      }
      const data: any = { chatId: chat.id, text: sendText };
      if (replyTo) {
        data.replyToId = replyTo.id;
        setReplyTo(null);
      }
      pendingPayloads.current[optimisticId] = data;
      const res = await sendMessageAck(data);
      delete pendingPayloads.current[optimisticId];
      if (res.ok && res.message) {
        onAddMessage(res.message);
      } else {
        // Socket path failed (offline shell, waking server, blocked
        // transport): retry once over REST before marking failed.
        try {
          const viaRest = await messagesApi.send(
            chat.id,
            data.replyToId ? { text: sendText, replyToId: data.replyToId } : { text: sendText },
          );
          onAddMessage(viaRest);
          if (getNotifPrefs().outgoingSound) playOutgoingPing();
          return;
        } catch {
          // Offline / server unreachable: persist the text so it survives
          // an app restart and send automatically when the network returns
          // (page.tsx drains the outbox). E2E-encrypted bodies are not
          // queued — the ciphertext is only valid for the live session.
          if (!encryptionOn) {
            enqueueOutbox(user?.id, { id: optimisticId, chatId: chat.id, text, ...(data.replyToId ? { replyToId: data.replyToId } : {}) });
            // Keep the bubble in "pending" state: the outbox flusher replaces
            // it with the server row when delivery succeeds.
            addToast("Message queued", "You're offline — it will send when you're back online.");
          } else {
            onFailOptimisticMessage?.(optimisticId);
            addToast("Message not delivered", res.error || "Failed to send message");
          }
          return;
        }
      }
      if (getNotifPrefs().outgoingSound) playOutgoingPing();
    },
    [chat.id, replyTo, sendMessageAck, user, onAddMessage, onAddOptimisticMessage, onFailOptimisticMessage, encryptionOn, addToast],
  );

  // Restore offline-queued messages as pending bubbles after an app
  // restart. page.tsx drains the queue; useChat.addMessage swaps the
  // pending bubble for the delivered row (same sender + text + chat).
  useEffect(() => {
    if (!user?.id) return;
    const queued = readOutbox(user.id).filter((item) => item.chatId === chat.id);
    for (const item of queued) {
      if (restoredOutboxIds.has(item.id)) continue;
      restoredOutboxIds.add(item.id);
      onAddOptimisticMessage({
        id: `outbox-${item.id}`,
        text: item.text,
        type: "text",
        fileUrl: null,
        fileName: null,
        fileSize: null,
        duration: null,
        reactions: null,
        senderId: user.id,
        chatId: chat.id,
        sender: {
          id: user.id,
          username: user.username || "",
          avatar: user.avatar || null,
        },
        readBy: "[]",
        createdAt: new Date(item.createdAt).toISOString(),
        _sending: true,
        ...(item.replyToId ? { replyToId: item.replyToId } : {}),
        ...(item.quotedStatusId ? { quotedStatusId: item.quotedStatusId } : {}),
      } as Message);
    }
  }, [chat.id, user?.id, onAddOptimisticMessage]);

  const handleRetryMessage = useCallback(
    async (failed: Message) => {
      if (encryptionOn) {
        addToast("Legacy local encryption is active", "Turn it off before retrying messages.");
        return;
      }
      const payload = pendingPayloads.current[failed.id];
      const data: any = payload || { chatId: chat.id, text: failed.text || "" };
      delete pendingPayloads.current[failed.id];
      onRemoveMessage?.(failed.id);
      const optimisticId = `optimistic-${Date.now()}-${Math.random()}`;
      onAddOptimisticMessage({ ...failed, id: optimisticId, _sending: true, _failed: false, createdAt: new Date().toISOString() });
      pendingPayloads.current[optimisticId] = data;
      const res = await sendMessageAck(data);
      delete pendingPayloads.current[optimisticId];
      if (res.ok && res.message) {
        onAddMessage(res.message);
      } else {
        onFailOptimisticMessage?.(optimisticId);
        addToast("Message not delivered", res.error || "Failed to send message");
      }
    },
    [chat.id, sendMessageAck, onAddMessage, onAddOptimisticMessage, onFailOptimisticMessage, onRemoveMessage, addToast, encryptionOn],
  );

  const editingRef = useRef<Message | null>(null);
  const handleEdit = useCallback((message: Message) => {
    setEditingMessage(message);
    editingRef.current = message;
  }, []);
  const handleSaveEdit = useCallback(
    async (text: string) => {
      if (encryptionOn) {
        addToast("Legacy local encryption is active", "Turn it off before editing messages.");
        return;
      }
      const msg = editingRef.current;
      if (!msg) return;
      try {
        const updated = await messagesApi.edit(msg.id, text);
        onUpdateMessage(updated);
        setEditingMessage(null);
        editingRef.current = null;
      } catch (err: any) {
        alert(err?.message || "Failed to edit");
      }
    },
    [onUpdateMessage, encryptionOn, addToast],
  );

  const handleSendFile = async (file: File, opts?: { viewOnce?: boolean }) => {
    if (encryptionOn) {
      addToast("Legacy local encryption is active", "Turn it off before sending files.");
      return;
    }
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("text", "");
      if (opts?.viewOnce) formData.append("viewOnce", "true");
      if (replyTo) {
        formData.append("replyToId", replyTo.id);
        setReplyTo(null);
      }
      const message = await messagesApi.send(chat.id, formData);
      onAddMessage(message);
    } catch (err: any) {
      console.error("Failed to send file:", err);
      addToast("File not sent", err?.message || "Upload failed. Check your connection and try again.");
    }
  };
  const handleSendVoice = async (blob: Blob) => {
    if (encryptionOn) {
      addToast("Legacy local encryption is active", "Turn it off before sending voice notes.");
      return;
    }
    try {
      const formData = new FormData();
      formData.append("file", blob, "voice.webm");
      formData.append("text", "");
      formData.append("type", "audio");
      const message = await messagesApi.send(chat.id, formData);
      onAddMessage(message);
    } catch (err: any) {
      console.error("Failed to send voice:", err);
      addToast("Voice note not sent", err?.message || "Upload failed. Check your connection and try again.");
    }
  };
  const handleReact = async (messageId: string, emoji: string) => {
    const updated = await messagesApi.react(messageId, emoji);
    onUpdateReaction(updated);
  };
  const handleDelete = async (messageId: string, mode: "everyone" | "me") => {
    emitDeleteMessage(chat.id, messageId, mode);
  };
  const handleStar = async (messageId: string) => {
    const result = await messagesApi.star(messageId);
    setStarredIds((prev) => {
      const next = new Set(prev);
      if (result.starred) next.add(messageId);
      else next.delete(messageId);
      return next;
    });
  };
  const handlePin = async (messageId: string) => {
    const newPinnedId = chat.pinnedMessageId === messageId ? null : messageId;
    emitPinMessage(chat.id, newPinnedId);
    if (onChatUpdate) {
      const updated = await chatsApi.get(chat.id);
      onChatUpdate({ ...updated, members: updated.members });
    }
  };
  const handleSearch = async (q: string) => {
    setSearchQuery(q);
    setSearchResultIndex(-1);
    if (!q.trim()) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }
    setIsSearching(true);
    try {
      const results = await messagesApi.list(chat.id, q);
      setSearchResults(results);
      if (results.length > 0) setSearchResultIndex(0);
    } catch {}
    setIsSearching(false);
  };
  const handleSendLocation = () => {
    if (encryptionOn) {
      addToast("Legacy local encryption is active", "Turn it off before sharing a location.");
      return;
    }
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: "Current Location",
        };
        sendMessage({
          chatId: chat.id,
          text: "",
          locationData: JSON.stringify(loc),
        });
      },
      () => {},
    );
  };
  const handleSendContact = async () => {
    if (encryptionOn) {
      addToast("Legacy local encryption is active", "Turn it off before sharing a contact.");
      return;
    }
    try {
      const users = await chatsApi.users();
      const contact = users[0];
      if (!contact) return;
      const contactData = {
        name: contact.username,
        phone: contact.phone || "",
      };
      sendMessage({
        chatId: chat.id,
        text: "",
        contactData: JSON.stringify(contactData),
      });
    } catch {}
  };
  const handleExport = async () => {
    setShowChatMenu(false);
    setExporting(true);
    try {
      const data = await messagesApi.exportChat(chat.id);
      const chatName = getChatName();
      const lines: string[] = [
        `Chat export: ${chatName}`,
        `Exported on: ${new Date().toLocaleString()}`,
        "",
      ];
      for (const msg of data) {
        const date = new Date(msg.createdAt);
        const dateStr = date.toLocaleDateString("en-US", {
          month: "2-digit",
          day: "2-digit",
          year: "numeric",
        });
        const timeStr = date.toLocaleTimeString("en-US", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        });
        const sender = msg.sender?.username || "Unknown";
        const text = msg.text || `[${msg.type}]`;
        lines.push(`[${dateStr}, ${timeStr}] ${sender}: ${text}`);
      }
      const blob = new Blob([lines.join("\n")], {
        type: "text/plain;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `flopram-chat-${chatName.replace(/[^a-zA-Z0-9]/g, "_")}-${new Date().toISOString().slice(0, 10)}.txt`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {}
    setExporting(false);
  };
  const handleMuteToggle = async () => {
    const next = !contactMuted;
    setContactMuted(next);
    try {
      await chatsApi.mute(chat.id, next);
    } catch {}
  };
  const otherUser = !chat.isGroup
    ? chat.members.find((m) => m.id !== user?.id)
    : null;
  const isBlocked = !!otherUser && blockedIds.has(otherUser.id);
  const handleBlockToggle = async () => {
    setShowChatMenu(false);
    if (!otherUser) return;
    const next = new Set(blockedIds);
    if (next.has(otherUser.id)) next.delete(otherUser.id);
    else next.add(otherUser.id);
    setBlockedIds(next);
    try {
      await authApi.updateProfile({
        blockedUsers: JSON.stringify(Array.from(next)),
      });
    } catch {}
  };
  const openListMenu = async () => {
    try {
      setFoldersCache(await launchApi.getFolders());
    } catch {
      setFoldersCache([]);
    }
    setShowListMenu(true);
  };
  const addToFolder = async (folder: any) => {
    setShowChatMenu(false);
    setShowListMenu(false);
    const ids: string[] = (folder.chats || []).map((c: any) => c.chatId);
    if (!ids.includes(chat.id)) ids.push(chat.id);
    try {
      await launchApi.updateFolder(folder.id, folder.name, folder.emoji, ids);
    } catch {}
  };
  const createListForChat = async () => {
    setShowChatMenu(false);
    setShowListMenu(false);
    const name = window.prompt("New list name");
    if (!name) return;
    try {
      await launchApi.createFolder(name, "folder", [chat.id]);
    } catch {}
  };
  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };
  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedIds(new Set());
  };
  const handleBulkDelete = async () => {
    for (const id of selectedIds) {
      try {
        await messagesApi.delete(id, "me");
      } catch {}
    }
    exitSelectMode();
    window.location.reload();
  };
  const handleClearChat = async () => {
    setShowChatMenu(false);
    if (!window.confirm("Clear all messages in this chat?")) return;
    try {
      await messagesApi.clearChat(chat.id);
      window.location.reload();
    } catch {}
  };
  const handleDeleteChat = async () => {
    setShowChatMenu(false);
    if (!window.confirm(`Delete chat with ${getChatName()}?`)) return;
    try {
      await chatsApi.deleteChat(chat.id);
      window.location.href = "/chat";
    } catch {}
  };
  const scrollToMessage = (msgId: string) => {
    setHighlightedMsgId(msgId);
    setTimeout(() => setHighlightedMsgId(null), 2000);
    document
      .getElementById(`msg-${msgId}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const navigateSearchResult = (direction: "up" | "down") => {
    if (searchResults.length === 0) return;
    let next: number;
    if (direction === "down")
      next =
        searchResultIndex < searchResults.length - 1
          ? searchResultIndex + 1
          : 0;
    else
      next =
        searchResultIndex > 0
          ? searchResultIndex - 1
          : searchResults.length - 1;
    setSearchResultIndex(next);
    scrollToMessage(searchResults[next].id);
  };
  const getChatName = () => {
    if (chat.name) return chat.name;
    const businessName = businessNameOf(chat);
    if (businessName) return businessName;
    const other = chat.members.find((m) => m.id !== user?.id);
    let nick: Record<string, string> = {};
    try {
      nick =
        typeof user?.nicknames === "string"
          ? JSON.parse(user.nicknames || "{}")
          : (user as any)?.nicknames || {};
    } catch {}
    if (other && nick[other.id]) return nick[other.id];
    return other?.username || "Unknown";
  };
  const formatLastSeen = (dateStr?: string) => {
    if (!dateStr) return "Offline";
    const d = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - d.getTime();
    if (diff < 60000) return "just now";
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
    return d.toLocaleDateString();
  };
  const getOnlineStatus = () => {
    if (chat.isGroup) return `${chat.members.length} members`;
    const other = chat.members.find((m) => m.id !== user?.id);
    if (other?.online) return "Online";
    return formatLastSeen(other?.lastSeen);
  };
  const typingText =
    typingUsers.size > 0
      ? `${Array.from(typingUsers.values()).join(", ")} typing`
      : "";
  const formatDateSep = (dateStr: string) => {
    const d = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - new Date(d.toDateString()).getTime();
    const today = new Date(now.toDateString()).getTime();
    const msgDay = new Date(d.toDateString()).getTime();
    if (msgDay === today) return "Today";
    if (msgDay === today - 86400000) return "Yesterday";
    return d.toLocaleDateString(undefined, {
      month: "long",
      day: "numeric",
      year: d.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
    });
  };

  return (
    <div className="flex-1 h-full min-h-0 max-h-full flex flex-col relative overflow-hidden bg-[#04060d]">
      {/* Flopram conversation canvas: deep navy atmosphere, soft light wells, film grain */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute inset-0" style={{ background: "radial-gradient(110% 70% at 85% -10%, rgba(47,123,255,0.10), transparent 55%), radial-gradient(90% 60% at 8% 108%, rgba(139,92,246,0.08), transparent 55%), linear-gradient(180deg, #070b16 0%, #04060d 55%, #020409 100%)" }} />
        <div
          className="absolute inset-0 opacity-[0.035]"
          style={{
            backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`,
          }}
        />
      </div>
      {chat.wallpaper && <WallpaperArt id={chat.wallpaper} />}

      <ChatHeader
        title={getChatName()}
        avatarUrl={chat.isGroup ? chat.avatar : (chat.members.find((m) => m.id !== user?.id)?.avatar || null)}
        avatarFallback={getChatName().charAt(0).toUpperCase()}
        avatarGradient={chat.isGroup ? "bg-gradient-to-br from-violet-500 to-indigo-600" : "bg-gradient-to-br from-emerald-500 to-teal-600"}
        avatarRing={chat.isGroup ? groupMemberHasUnviewed : !!(otherStatusUser && unviewedStatusIds.has(otherStatusUser.id))}
        onAvatarTap={handleAvatarTap}
        onAvatarImageTap={(src) => setMediaViewer({ src, type: "image", alt: `${getChatName()} profile picture` })}
        online={chat.isGroup ? null : (chat.members.find((m) => m.id !== user?.id)?.online ?? null)}
        status={typingText ? (
          <span className="text-emerald-400 font-medium">
            {typingText}
            <span className="inline-flex ml-1 gap-0.5">
              <span className="w-1 h-1 rounded-full bg-emerald-400 animate-bounce [animation-delay:0ms]" />
              <span className="w-1 h-1 rounded-full bg-emerald-400 animate-bounce [animation-delay:150ms]" />
              <span className="w-1 h-1 rounded-full bg-emerald-400 animate-bounce [animation-delay:300ms]" />
            </span>
          </span>
        ) : (
          <span className="text-white/40">{getOnlineStatus()}</span>
        )}
        isApple={isApple}
        showBack={!!onBack}
        onBack={onBack}
        onTitleTap={() => {
          if (chat.isGroup) onOpenGroupInfo();
          else setShowProfile(true);
        }}
      >
          {nudgeTokens !== null && (
            <span className="hidden sm:flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400">
              <Bell className="w-3 h-3" /> {nudgeTokens}
            </span>
          )}
          <Tooltip content="Search messages" side="bottom">
            <button
              onClick={() => setShowSearch(!showSearch)}
              aria-label="Search messages"
              className={`w-9 h-9 md:w-8 md:h-8 rounded-full border flex items-center justify-center transition-all hover:scale-[1.03] active:scale-[0.96] ${showSearch ? "bg-white text-black border-white" : "bg-white/[0.06] border-white/10 text-white/60 hover:text-white hover:bg-white/10"}`}
            >
              <Search className="w-4 h-4" />
            </button>
          </Tooltip>
          {!chat.isGroup ? (
            <span className="hidden md:flex items-center gap-1">
              <Tooltip content="Voice call" side="bottom">
                <button
                  onClick={() => onOpenCall("voice")}
                  aria-label="Voice call"
                  className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition-all hover:scale-[1.03] active:scale-[0.96]"
                >
                  <Phone className="w-4 h-4" />
                </button>
              </Tooltip>
              <Tooltip content="Video call" side="bottom">
                <button
                  onClick={() => onOpenCall("video")}
                  aria-label="Video call"
                  className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/10 text-white/60 flex items-center justify-center hover:text-white hover:bg-white/10 transition-all hover:scale-[1.03] active:scale-[0.96]"
                >
                  <Video className="w-4 h-4" />
                </button>
              </Tooltip>
            </span>
          ) : (
            <span className="hidden md:block">
              <Tooltip content="Group info" side="bottom">
                <button
                  onClick={onOpenGroupInfo}
                  aria-label="Group info"
                  className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/60 hover:text-white hover:scale-[1.03] active:scale-[0.96] transition-all"
                >
                  <Info className="w-4 h-4" />
                </button>
              </Tooltip>
            </span>
          )}
          <span className="hidden md:block">
            <Tooltip
              content={
                encryptionOn
                  ? "Legacy local encryption active — not end-to-end encrypted"
                  : "Secure end-to-end encryption is not available yet"
              }
              side="bottom"
            >
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  toggleEncryption();
                }}
                className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors ${encryptionOn ? "bg-emerald-500/15 border-emerald-500/20 text-emerald-400" : "bg-white/[0.06] border-white/10 text-white/30 hover:text-white/60"}`}
                title={encryptionOn ? "Legacy local encryption (not E2EE)" : "Secure E2EE unavailable"}
              >
                {encryptionOn ? <Info className="w-4 h-4" /> : <Info className="w-4 h-4" />}
              </button>
            </Tooltip>
          </span>
          <div className="relative" ref={chatMenuRef}>
            <button
              onClick={(e) => {
                e.stopPropagation();
                setShowChatMenu(!showChatMenu);
              }}
              className="w-9 h-9 md:w-8 md:h-8 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/60 hover:text-white"
              aria-label="Chat menu"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
            {showChatMenu && (
              <div
                className="absolute right-0 top-full mt-2 w-60 bg-[#141418]/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl py-1.5 z-30 max-h-[70vh] overflow-y-auto"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  onClick={() => {
                    setShowChatMenu(false);
                    if (chat.isGroup) onOpenGroupInfo();
                    else setShowProfile(true);
                  }}
                  className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left"
                >
                  <UserIcon className="w-4 h-4" />
                  {chat.isGroup ? "Group info" : "Contact info"}
                </button>
                <button
                  onClick={() => {
                    setShowChatMenu(false);
                    setShowSearch(true);
                  }}
                  className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left"
                >
                  <Search className="w-4 h-4" />
                  Search
                </button>
                {!chat.isGroup && (
                  <>
                    <button
                      onClick={() => {
                        setShowChatMenu(false);
                        onOpenCall("voice");
                      }}
                      className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left"
                    >
                      <Phone className="w-4 h-4" />
                      Voice call
                    </button>
                    <button
                      onClick={() => {
                        setShowChatMenu(false);
                        onOpenCall("video");
                      }}
                      className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left"
                    >
                      <Video className="w-4 h-4" />
                      Video call
                    </button>
                  </>
                )}
                <button
                  onClick={() => {
                    setShowChatMenu(false);
                    toggleEncryption();
                  }}
                  className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left"
                >
                  {encryptionOn ? <Info className="w-4 h-4 text-amber-300" /> : <Info className="w-4 h-4" />}
                  Legacy local encryption
                  <span className="ml-auto text-xs text-white/35">{encryptionOn ? "On · not E2EE" : "Unavailable"}</span>
                </button>
                <div className="h-px bg-white/[0.06] my-1" />
                <button
                  onClick={() => {
                    setShowChatMenu(false);
                    setSelectMode(true);
                    setSelectedIds(new Set());
                  }}
                  className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left"
                >
                  <Repeat className="w-4 h-4" />
                  Select messages
                </button>
                <div className="h-px bg-white/[0.06] my-1" />
                <button
                  onClick={() => {
                    setShowChatMenu(false);
                    handleMuteToggle();
                  }}
                  className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left"
                >
                  <Bell className="w-4 h-4" /> Mute notifications
                  {contactMuted && (
                    <Check className="ml-auto w-4 h-4 text-emerald-400" />
                  )}
                </button>
                <button
                  onClick={() => {
                    setShowChatMenu(false);
                    setShowTemporalZone(true);
                  }}
                  className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left"
                >
                  <Timer className="w-4 h-4" /> Disappearing messages
                  <span className="ml-auto text-xs text-white/30">
                    {chat.temporalZone || "off"}
                  </span>
                </button>
                <button
                  onClick={() => {
                    setShowChatMenu(false);
                    setShowWallpaper(true);
                  }}
                  className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left"
                >
                  <ImageIcon className="w-4 h-4" /> Chat wallpaper
                  <span className="ml-auto text-xs text-white/30">
                    {chat.wallpaper ? "set" : "off"}
                  </span>
                </button>
                <button
                  onClick={() => {
                    setShowChatMenu(false);
                    setShowEphemeral(true);
                  }}
                  className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-emerald-500/10 border border-emerald-500/20 text-sm text-emerald-300 text-left"
                >
                  <HelpCircle className="w-4 h-4 text-emerald-300" />
                  Ephemeral Zone (No Trace)
                  <span className="ml-auto text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/20">
                    ONION
                  </span>
                </button>
                <div className="h-px bg-white/[0.06] my-1" />
                {!showListMenu ? (
                  <button
                    onClick={openListMenu}
                    className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left"
                  >
                    <ListPlus className="w-4 h-4" />
                    Add to list
                    <ChevronRight className="ml-auto w-3.5 h-3.5 text-white/30" />
                  </button>
                ) : (
                  <>
                    <div className="px-3 pt-1.5 pb-1 text-[11px] uppercase tracking-wider text-white/30">
                      Add to list
                    </div>
                    {foldersCache.map((f) => (
                      <button
                        key={f.id}
                        onClick={() => addToFolder(f)}
                        className="w-full px-3 py-2 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left"
                      >
                        <span className="flex items-center gap-2">
                          <Folder className="w-4 h-4" />
                          {f.name}
                        </span>
                        {(f.chats || []).some(
                          (c: any) => c.chatId === chat.id,
                        ) && (
                          <Check className="ml-auto w-4 h-4 text-emerald-400" />
                        )}
                      </button>
                    ))}
                    <button
                      onClick={createListForChat}
                      className="w-full px-3 py-2 flex items-center gap-2 hover:bg-white/[0.06] text-sm text-emerald-400 text-left"
                    >
                      <Plus className="w-4 h-4" /> New list
                    </button>
                    <button
                      onClick={() => setShowListMenu(false)}
                      className="w-full px-3 py-2 text-xs text-white/40 text-left hover:text-white/70 flex items-center gap-2"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" /> Back
                    </button>
                  </>
                )}
                <button
                  onClick={handleExport}
                  disabled={exporting}
                  className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left"
                >
                  {exporting ? (
                    <span className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  {exporting ? "Exporting…" : "Export chat"}
                </button>
                {(onBack || onClose) && (
                  <button
                    onClick={() => {
                      setShowChatMenu(false);
                      if (onClose) onClose();
                      else onBack!();
                    }}
                    className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left"
                  >
                    <X className="w-4 h-4" />
                    Close chat
                  </button>
                )}
                <div className="h-px bg-white/[0.06] my-1" />
                <button
                  onClick={() => {
                    setShowChatMenu(false);
                    setShowMoodMenu(!showMoodMenu);
                  }}
                  className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left"
                >
                  <MoodIcon className="w-4 h-4" /> Mood sync{" "}
                  {mood ? (
                    <span className="ml-auto text-xs text-violet-300">
                      {mood}
                    </span>
                  ) : null}
                </button>
                <div className="h-px bg-white/[0.06] my-1" />
                <button
                  onClick={() => {
                    setShowChatMenu(false);
                    setShowGhost(true);
                  }}
                  className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left"
                >
                  <Ghost className="w-4 h-4" /> Ghost Mode
                </button>
                <button
                  onClick={async () => {
                    setShowChatMenu(false);
                    try {
                      await chatExtrasApi.archive(
                        chat.id,
                        !(chat as any).myArchived,
                      );
                      window.location.reload();
                    } catch {}
                  }}
                  className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left"
                >
                  <Folder className="w-4 h-4" />
                  {(chat as any).myArchived ? "Unarchive chat" : "Archive chat"}
                </button>
                <div className="h-px bg-white/[0.06] my-1" />
                {!chat.isGroup && otherUser && (
                  <button
                    onClick={handleBlockToggle}
                    className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-red-500/10 text-sm text-red-400 text-left"
                  >
                    <Ban className="w-4 h-4" />
                    {isBlocked
                      ? `Unblock ${otherUser.username}`
                      : `Block ${otherUser.username}`}
                  </button>
                )}
                <button
                  onClick={handleClearChat}
                  className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-red-500/10 text-sm text-red-400 text-left"
                >
                  <X className="w-4 h-4" />
                  Clear chat
                </button>
                <button
                  onClick={handleDeleteChat}
                  className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-red-500/10 text-sm text-red-400 text-left"
                >
                  <X className="w-4 h-4" />
                  Delete chat
                </button>
              </div>
            )}
          </div>
        </ChatHeader>

      {txContext && onViewTransaction && (
        <TransactionContextCard context={txContext} onView={onViewTransaction} />
      )}

      {!sockConnected && (
        <div className="relative z-10 px-4 py-2 bg-amber-500/10 border-b border-amber-500/20 flex items-center justify-center gap-2">
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
          <span className="text-amber-300 text-xs font-medium">Reconnecting… messages will send when you&apos;re back online</span>
        </div>
      )}

      {showSearch && (
        <div className="relative z-10 px-3 py-2.5 bg-[#050508]/80 backdrop-blur-xl border-b border-white/[0.06] flex items-center gap-2">
          <div className="flex-1 relative">
            <Search className="w-4 h-4 text-white/30 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchResultIndex(-1);
                handleSearch(e.target.value);
              }}
              placeholder="Search in conversation"
              autoFocus
              className="w-full pl-9 pr-3 py-2 bg-white/[0.06] border border-white/[0.08] rounded-full text-sm text-white placeholder:text-white/30 focus:outline-none focus:bg-white/[0.08] focus:border-white/15"
            />
          </div>
          {searchQuery && (
            <span className="text-xs text-white/40 tabular-nums">
              {searchResults.length
                ? `${searchResultIndex + 1}/${searchResults.length}`
                : "0/0"}
            </span>
          )}
          {searchResults.length > 0 && (
            <>
              <button
                onClick={() => navigateSearchResult("up")}
                className="w-7 h-7 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/60 hover:text-white"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
              <button
                onClick={() => navigateSearchResult("down")}
                className="w-7 h-7 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/60 hover:text-white"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </>
          )}
          {isSearching && (
            <span className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
          )}
          <button
            onClick={() => {
              setShowSearch(false);
              setSearchQuery("");
              setSearchResults([]);
            }}
            className="text-xs text-white/50 hover:text-white px-2"
          >
            Cancel
          </button>
        </div>
      )}

      {chat.pinnedMessage && !searchQuery && (
        <button
          className="relative z-10 mx-3 mt-2 p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/15 flex items-center gap-2.5 cursor-pointer hover:bg-amber-500/[0.12] transition-colors"
          onClick={() => scrollToMessage(chat.pinnedMessageId!)}
        >
          <span className="w-7 h-7 rounded-full bg-amber-500/15 border border-amber-500/20 flex items-center justify-center flex-shrink-0">
            <Pin className="w-3.5 h-3.5 text-amber-400" />
          </span>
          <div className="min-w-0 flex-1 text-left">
            <p className="text-xs font-medium text-amber-300 truncate">
              {chat.pinnedMessage.sender?.username}:{" "}
              {chat.pinnedMessage.text || "Media"}
            </p>
            <p className="text-[11px] text-amber-300/60">
              Pinned • tap to jump
            </p>
          </div>
          <ChevronRight className="w-4 h-4 text-amber-400/40" />
        </button>
      )}

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-4 py-4"
        style={
          chat.wallpaper ? { backgroundColor: "rgba(0,0,0,0.35)" } : undefined
        }
      >
        {displayMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-16">
            <div className="w-20 h-20 rounded-full bg-white/[0.04] border border-white/[0.06] flex items-center justify-center mb-4">
              <MessageCircle className="w-8 h-8 text-white/20" />
            </div>
            <p className="text-white font-medium text-sm">
              {searchQuery ? "No results" : `Chat with ${getChatName()}`}
            </p>
            <p className="text-white/30 text-xs mt-1 max-w-[260px]">
              {searchQuery
                ? `No messages match "${searchQuery}"`
                : "Messages are private to this chat. Send a message to start."}
            </p>
          </div>
        ) : (
          <>
            {displayMessages.map((msg, index) => {
              const prev = displayMessages[index - 1];
              const next = displayMessages[index + 1];
              const isGroupedWithPrevious =
                !!prev &&
                prev.senderId === msg.senderId &&
                new Date(msg.createdAt).getTime() -
                  new Date(prev.createdAt).getTime() <
                  5 * 60 * 1000;
              const isGroupedWithNext =
                !!next &&
                next.senderId === msg.senderId &&
                new Date(next.createdAt).getTime() -
                  new Date(msg.createdAt).getTime() <
                  5 * 60 * 1000;
              const showDateSep =
                !prev ||
                new Date(prev.createdAt).toDateString() !==
                  new Date(msg.createdAt).toDateString();
              return (
                <div key={msg.id}>
                  {showDateSep && (
                    <div className="flex justify-center my-4">
                      <span className="px-3 py-1 rounded-full bg-white/[0.06] border border-white/[0.06] backdrop-blur text-[11px] font-medium tracking-wide text-white/50">
                        {formatDateSep(msg.createdAt)}
                      </span>
                    </div>
                  )}
                  <div
                    id={`msg-${msg.id}`}
                    className={`relative ${selectMode ? "cursor-pointer" : ""}`}
                  >
                    {selectMode && (
                      <>
                        <div
                          className="absolute inset-0 z-10"
                          onClick={() => toggleSelect(msg.id)}
                        />
                        <button
                          onClick={() => toggleSelect(msg.id)}
                           className={`absolute left-0 top-1/2 -translate-y-1/2 z-20 w-5 h-5 rounded-full border flex items-center justify-center ${selectedIds.has(msg.id) ? "bg-[#2f7bff] border-[#2f7bff]" : "bg-white/[0.06] border-white/20"}`}
                          aria-label={selectedIds.has(msg.id) ? "Deselect message" : "Select message"}
                        >
                          {selectedIds.has(msg.id) && (
                            <Check className="w-3 h-3 text-white" strokeWidth={3} />
                          )}
                        </button>
                      </>
                    )}
                    <MessageBubble
                      message={msg}
                      isOwn={msg.senderId === user?.id}
                      onReact={handleReact}
                      onImageClick={(src) => setMediaViewer({ src, type: "image" })}
                      onVideoClick={(src) => setMediaViewer({ src, type: "video" })}
                      onDelete={handleDelete}
                      onForward={onForward}
                      onStar={handleStar}
                      onReply={(m) => setReplyTo(m)}
                      onPin={handlePin}
                      onBranch={(msgId) => setShowBranch(msgId)}
                      onNudge={(senderId) => handleNudge(senderId)}
                      onSaved={(msgId) => handleSave(msgId)}
                      onTranslate={(msgId) => handleTranslate(msgId)}
                      onSelfDestruct={(msgId) => handleSelfDestruct(msgId)}
                      onEdit={handleEdit}
                      isSaved={savedIds.has(msg.id)}
                      showSender={chat.isGroup}
                      searchHighlight={searchQuery || null}
                      isPinned={chat.pinnedMessageId === msg.id}
                      isStarred={starredIds.has(msg.id)}
                      decryptedText={decryptedTexts[msg.id]}
                      translatedText={translations[msg.id] || null}
                      onClearTranslation={handleClearTranslation}
                      onRetry={handleRetryMessage}
                      chatId={chat.id}
                      currentUserId={user?.id}
                      temporalZone={chat.temporalZone}
                      onSenderTap={(sender) => {
                        const full = chat.members.find(
                          (m) => m.id === sender.id,
                        );
                        if (full) onOpenProfile?.(full);
                      }}
                      isHighlighted={highlightedMsgId === msg.id}
                      isFirstInGroup={!isGroupedWithPrevious}
                      isLastInGroup={!isGroupedWithNext}
                    />
                  </div>
                </div>
              );
            })}
            {typingUsers.size > 0 && (
              <div className="flex justify-start mt-2">
                <div className="px-3 py-2 rounded-2xl bg-white/[0.06] border border-white/[0.06] backdrop-blur flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-white/60 animate-bounce [animation-delay:0ms]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-white/60 animate-bounce [animation-delay:150ms]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-white/60 animate-bounce [animation-delay:300ms]" />
                </div>
              </div>
            )}
          </>
        )}
        <div ref={messagesEndRef} />
      </div>

      {showScrollDown && (
        <button
          onClick={() =>
            scrollRef.current?.scrollTo({ top: 99999, behavior: "smooth" })
          }
          className="absolute z-20 bottom-20 right-4 w-9 h-9 rounded-full bg-[#1a1a1e] border border-white/10 shadow-xl flex items-center justify-center text-white/70 hover:text-white"
        >
          <ChevronDown className="w-4 h-4" />
        </button>
      )}

      {showMoodMenu && (
        <div
          className="absolute z-30 bottom-[76px] left-3 right-3 sm:left-auto sm:right-16 sm:w-72 bg-[#141418]/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl p-3"
          onClick={(e) => e.stopPropagation()}
        >
          <p className="text-white/50 text-[11px] uppercase tracking-wider mb-2">
            Mood sync — everyone in this chat sees it
          </p>
          <div className="grid grid-cols-4 gap-2">
            {([
              { id: "study", Icon: BookOpen },
              { id: "party", Icon: PartyPopper },
              { id: "chill", Icon: Smile },
              { id: "focus", Icon: Crosshair },
              { id: "love", Icon: Heart },
              { id: "gaming", Icon: Gamepad2 },
              { id: "movie", Icon: Clapperboard },
              { id: "coffee", Icon: Coffee },
            ]).map(({ id, Icon }) => (
              <button
                key={id}
                onClick={() => {
                  setMood(id);
                  getSocket()?.emit("mood-sync", { chatId: chat.id, mood: id });
                  setShowMoodMenu(false);
                }}
                aria-label={`Set mood: ${id}`}
                className={`py-2.5 rounded-xl transition-colors flex items-center justify-center ${mood === id ? "bg-violet-600/40 border border-violet-500/50 text-white" : "bg-white/[0.05] hover:bg-white/[0.09] text-white/60 hover:text-white"}`}
                title={id}
              >
                <Icon className="w-5 h-5" />
              </button>
            ))}
          </div>
          {mood && (
            <button
              onClick={() => {
                setMood(null);
                setShowMoodMenu(false);
              }}
              className="mt-2 text-xs text-white/40 hover:text-white/70"
            >
              Clear mood
            </button>
          )}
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
            onStatusReply?.(userId, username, statusId, text, preview);
          }}
        />
      )}
      {showProfile &&
        !chat.isGroup &&
        (() => {
          const other = chat.members.find((m) => m.id !== user?.id);
          if (!other) return null;
          return (
            <UserProfileModal
              user={other}
              onClose={() => setShowProfile(false)}
              onAvatarClick={(src) => setMediaViewer({ src, type: "image", alt: `${other.username}'s profile picture` })}
              onMessage={(u) => {
                setShowProfile(false); /* Handled by changing chat */
              }}
              onAudioCall={() => {
                setShowProfile(false);
                onOpenCall?.("voice");
              }}
              onVideoCall={() => {
                setShowProfile(false);
                onOpenCall?.("video");
              }}
              chatId={chat.id}
              muted={contactMuted}
              onMutedChange={setContactMuted}
            />
          );
        })()}

      {showBranch && (
        <BranchPanel
          chatId={chat.id}
          parentMessageId={showBranch}
          onClose={() => setShowBranch(null)}
          onMerge={(msg) => {
            onAddMessage(msg);
            setShowBranch(null);
          }}
        />
      )}
      {showTemporalZone && (
        <div
          className="absolute inset-0 z-40 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setShowTemporalZone(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#141418]/95 backdrop-blur-xl border border-white/10 rounded-2xl p-4 shadow-2xl"
          >
            <TemporalZone
              chatId={chat.id}
              currentZone={chat.temporalZone || "permanent"}
              onUpdate={(zone) => {
                if (onChatUpdate)
                  onChatUpdate({ ...chat, temporalZone: zone } as Chat);
                setShowTemporalZone(false);
              }}
            />
          </div>
        </div>
      )}
      {showWallpaper && (
        <WallpaperPicker
          value={chat.wallpaper || null}
          saving={savingWallpaper}
          onClose={() => setShowWallpaper(false)}
          onSelect={async (value) => {
            setSavingWallpaper(true);
            try {
              await chatsApi.setWallpaper(chat.id, value);
              if (onChatUpdate) {
                const updated = await chatsApi.get(chat.id);
                onChatUpdate({ ...updated, members: updated.members });
              }
              setShowWallpaper(false);
            } catch (err: any) {
              addToast("Wallpaper not saved", err?.message || "Try again.");
            } finally {
              setSavingWallpaper(false);
            }
          }}
        />
      )}
      {showEphemeral && (
        <EphemeralZoneOverlay
          chatId={chat.id}
          myAlias={
            user?.username
              ? `${user.username}_${Math.floor(Math.random() * 99)}`
              : "Anon"
          }
          onClose={() => setShowEphemeral(false)}
        />
      )}

      {showGhost && (
        <div
          className="absolute inset-0 z-40 bg-[#050508] flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          <GhostChat onClose={() => setShowGhost(false)} />
        </div>
      )}

      {selectMode && (
        <div className="relative z-10 flex-shrink-0 flex items-center justify-between px-4 py-2.5 border-t border-white/[0.06] bg-[#0a0a0e]/95 backdrop-blur-xl">
          <button
            onClick={exitSelectMode}
            className="text-sm text-white/60 hover:text-white"
          >
            Cancel
          </button>
          <span className="text-xs text-white/40 tabular-nums">
            {selectedIds.size} selected
          </span>
          <button
            onClick={handleBulkDelete}
            disabled={selectedIds.size === 0}
            className="text-sm text-red-400 disabled:text-white/20 hover:text-red-300"
          >
            Delete for me
          </button>
        </div>
      )}

      {smartReplies.length > 0 && !editingMessage && (
        <div className="relative z-10 flex-shrink-0 px-3 pt-1 pb-0">
          <div className="rounded-2xl border border-cyan-300/[0.14] bg-[#0a0f1c]/70 backdrop-blur-xl px-2.5 py-2">
            <div className="flex items-center gap-1.5 px-1 pb-1.5">
              <Sparkles className="w-3 h-3 text-cyan-300" />
              <span className="text-[9px] font-bold tracking-[0.16em] text-cyan-200">FLOPRAM AI</span>
              <span className="text-[10px] text-white/30">· tap to send</span>
            </div>
            <div className="flex gap-1.5 overflow-x-auto items-center">
              {smartReplies.map((s, i) => (
                <button
                  key={i}
                  onClick={() => handleSendText(s)}
                  className="flex-shrink-0 max-w-[220px] truncate px-3 py-1.5 rounded-full text-xs bg-white/[0.05] border border-white/10 text-white/75 hover:border-cyan-300/40 hover:text-white transition-all active:scale-95 animate-arrival-fade"
                  style={{ animationDelay: `${i * 60}ms` }}
                  title={s}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="relative z-10 flex-shrink-0 bg-transparent">
        <MessageInput
          onSendText={editingMessage ? handleSaveEdit : handleSendText}
          onSendFile={handleSendFile}
          onSendVoice={handleSendVoice}
          onSendLocation={handleSendLocation}
          onSendContact={handleSendContact}
          onPaymentSent={(m) => onAddMessage(m)}
          onTyping={() => emitTyping(chat.id, user?.username || "")}
          onStopTyping={() => emitStopTyping(chat.id)}
          replyTo={editingMessage ? null : replyTo}
          onCancelReply={() => setReplyTo(null)}
          initialText={editingMessage?.text || inquiryDraft || undefined}
          editing={!!editingMessage}
          onCancelEdit={() => setEditingMessage(null)}
          currentUserId={user?.id}
          members={chat.members.map((m) => ({
            id: m.id,
            username: m.username,
            avatar: m.avatar,
          }))}
          chatId={chat.id}
          businessName={businessNameOf(chat)}
        />
      </div>
      {mediaViewer && (
        <MediaViewer
          src={mediaViewer.src}
          type={mediaViewer.type}
          alt={mediaViewer.alt}
          onClose={() => setMediaViewer(null)}
        />
      )}
    </div>
  );
}
