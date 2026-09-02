"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { Chat, Message, User } from "@/lib/types";
import { useAuth } from "@/hooks/useAuth";
import { useSocket } from "@/hooks/useSocket";
import { authApi, launchApi, messagesApi, chatsApi, aiSmartApi, chatExtrasApi } from "@/lib/api";
import { getNotifPrefs, playOutgoingPing } from "@/lib/notifPrefs";
import { getSocket } from "@/lib/socket";
import GhostChat from "./GhostChat";
import MessageBubble from "./MessageBubble";
import MessageInput from "./MessageInput";
import { ensureChatKey, encryptMessage, decryptMessage, isEncryptionEnabled, setEncryptionEnabled, getChatKey } from "@/lib/crypto";
import BranchPanel from "./BranchPanel";
import TemporalZone from "./TemporalZone";
import EphemeralZoneOverlay from "./EphemeralZoneOverlay";
import InterruptibilityRadar from "./InterruptibilityRadar";
import { featuresApi, ephemeralApi } from "@/lib/api";
import Tooltip from "./ui/Tooltip";

interface ChatWindowProps {
  chat: Chat;
  messages: Message[];
  onAddMessage: (message: Message) => void;
  onAddOptimisticMessage: (message: Message) => void;
  onUpdateMessage: (message: Message) => void;
  onUpdateReaction: (message: Message) => void;
  onOpenCall: (type: "voice" | "video") => void;
  onUpdateRead: (chatId: string, messageIds: string[]) => void;
  onOpenGroupInfo: () => void;
  onOpenProfile?: (user: User) => void;
  onForward?: (message: Message) => void;
  onChatUpdate?: (chat: Chat) => void;
  onBack?: () => void;
  onClose?: () => void;
}

export default function ChatWindow({
  chat, messages, onAddMessage, onAddOptimisticMessage, onUpdateMessage, onUpdateReaction,
  onOpenCall, onUpdateRead, onOpenGroupInfo, onOpenProfile, onForward, onChatUpdate, onBack, onClose,
}: ChatWindowProps) {
  const { user } = useAuth();
  const [typingUsers, setTypingUsers] = useState<Map<string, string>>(new Map());
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Message[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const [starredIds, setStarredIds] = useState<Set<string>>(new Set());
  const [encryptionOn, setEncryptionOn] = useState(false);
  const [decryptedTexts, setDecryptedTexts] = useState<Record<string, string>>({});
  const [showChatMenu, setShowChatMenu] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [showContactInfo, setShowContactInfo] = useState(false);
  const [searchResultIndex, setSearchResultIndex] = useState(-1);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [contactMuted, setContactMuted] = useState(false);
  const [showBranch, setShowBranch] = useState<string | null>(null);
  const [showTemporalZone, setShowTemporalZone] = useState(false);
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
  try { return new Set(JSON.parse(((user as any)?.blockedUsers as string) || "[]")); } catch { return new Set(); }
});
const [smartReplies, setSmartReplies] = useState<string[]>([]);
const [mood, setMood] = useState<string | null>(chat.mood || null);
const [showMoodMenu, setShowMoodMenu] = useState(false);
const [showGhost, setShowGhost] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const chatMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = (e: Event) => {
      if (chatMenuRef.current && !chatMenuRef.current.contains(e.target as Node)) setShowChatMenu(false);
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
    featuresApi.getNudgeTokens().then((d) => setNudgeTokens(d.nudgeTokens)).catch(() => {});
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
        if (result.saved) next.add(messageId); else next.delete(messageId);
        return next;
      });
    } catch {}
  };
  const handleTranslate = async (messageId: string) => {
    const msg = messages.find((m) => m.id === messageId);
    if (!msg?.text) return;
    try {
      const result = await launchApi.translate(msg.text, "English");
      alert(`Translated: ${result.translated}`);
    } catch {}
  };
  const handleSelfDestruct = async (messageId: string) => {
    const h = prompt("Self-destruct after how many hours?", "1");
    if (!h || isNaN(Number(h))) return;
    try {
      await launchApi.setSelfDestruct(messageId, Number(h));
      alert(`Message will self-destruct in ${h} hours`);
    } catch {}
  };

  const { joinChat, sendMessage, emitTyping, emitStopTyping, emitReadMessages, emitDeleteMessage, emitPinMessage } = useSocket({
    onMessage: (message) => { if (message.chatId === chat.id) onAddMessage(message); },
    onTyping: (data) => {
      if (data.chatId === chat.id && data.userId !== user?.id) {
        setTypingUsers((prev) => new Map(prev).set(data.userId, data.username || "Someone"));
      }
    },
    onStopTyping: (data) => {
      if (data.chatId === chat.id) {
        setTypingUsers((prev) => { const n = new Map(prev); n.delete(data.userId); return n; });
      }
    },
    onMessageDeleted: (data) => { if (data.chatId === chat.id) onUpdateMessage(data.message); },
  });

  useEffect(() => {
    setEncryptionOn(isEncryptionEnabled(chat.id));
    setDecryptedTexts({});
  }, [chat.id]);

  useEffect(() => {
    joinChat(chat.id);
    const unreadIds = messages.filter((m) => {
      const readBy = JSON.parse(m.readBy || "[]");
      return m.senderId !== user?.id && !readBy.includes(user?.id);
    }).map((m) => m.id);
    if (unreadIds.length > 0) {
      emitReadMessages(chat.id, unreadIds);
      onUpdateRead(chat.id, unreadIds);
    }
    messagesApi.list(chat.id).then((msgs: any[]) => {
      const ids = new Set<string>();
      msgs.forEach((m: any) => { if (m._count?.starredBy > 0) ids.add(m.id); });
      setStarredIds(ids);
    }).catch(() => {});
  }, [chat.id]);

  useEffect(() => {
    if (!showScrollDown) messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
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
        if (msg.type === "text" && msg.text && !decryptedTexts[msg.id] && !msg._sending) {
          try {
            const dec = await decryptMessage(msg.text, key);
            if (dec !== "[encrypted message]") updates[msg.id] = dec;
          } catch {}
        }
      }
      if (Object.keys(updates).length > 0) setDecryptedTexts((prev) => ({ ...prev, ...updates }));
    };
    decryptAll();
  }, [messages, encryptionOn, chat.id]);

  const toggleEncryption = async () => {
    const next = !encryptionOn;
    setEncryptionOn(next);
    setEncryptionEnabled(chat.id, next);
    if (next) await ensureChatKey(chat.id);
    if (!next) setDecryptedTexts({});
  };

  const displayMessages = searchQuery ? searchResults : messages;

  useEffect(() => {
    const onVis = () => {};
    document.addEventListener("visibilitychange", onVis);
    const sock = getSocket();
    const onMood = (d: any) => { if (d.chatId === chat.id) setMood(d.mood); };
    sock?.on("mood-sync", onMood);
    return () => { sock?.off("mood-sync", onMood); document.removeEventListener("visibilitychange", onVis); };
  }, [chat.id]);

  // Visual Viewport API for keyboard handling on mobile
  useEffect(() => {
    const vp = window.visualViewport;
    if (!vp) return;
    const handleResize = () => {
      const height = window.innerHeight - vp.height;
      setKeyboardHeight(height > 0 ? height : 0);
    };
    vp.addEventListener("resize", handleResize);
    handleResize(); // Initial measurement
    return () => vp.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    setSmartReplies([]);
    if (encryptionOn) return;
    const last = displayMessages[displayMessages.length - 1];
    if (!last || last.senderId === user?.id) return;
    const t = setTimeout(() => {
      aiSmartApi.suggest(displayMessages.slice(-6).map((m: any) => ({ senderName: m.sender?.username || "?", text: m.text || "" })))
        .then((d: any) => setSmartReplies((d.suggestions || []).slice(0, 3)))
        .catch(() => {});
    }, 600);
    return () => clearTimeout(t);
  }, [displayMessages, encryptionOn]);

  const handleSendText = useCallback(async (text: string) => {
    let sendText = text;
    if (encryptionOn && text) {
      const key = await ensureChatKey(chat.id);
      sendText = await encryptMessage(text, key);
    }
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
      sender: { id: user?.id || "", username: user?.username || "", avatar: user?.avatar || null },
      readBy: "[]",
      createdAt: new Date().toISOString(),
      _sending: true,
      ...(replyTo ? { replyToId: replyTo.id, replyTo: { id: replyTo.id, text: replyTo.text, sender: replyTo.sender } } : {}),
    };
    onAddOptimisticMessage(optimisticMessage);
    const data: any = { chatId: chat.id, text: sendText };
    if (replyTo) { data.replyToId = replyTo.id; setReplyTo(null); }
    sendMessage(data);
    if (getNotifPrefs().outgoingSound) playOutgoingPing();
  }, [chat.id, replyTo, sendMessage, user, onAddOptimisticMessage, encryptionOn]);

  const editingRef = useRef<Message | null>(null);
  const handleEdit = useCallback((message: Message) => { setEditingMessage(message); editingRef.current = message; }, []);
  const handleSaveEdit = useCallback(async (text: string) => {
    const msg = editingRef.current;
    if (!msg) return;
    try {
      const updated = await messagesApi.edit(msg.id, text);
      onUpdateMessage(updated);
      setEditingMessage(null);
      editingRef.current = null;
    } catch (err: any) { alert(err?.message || "Failed to edit"); }
  }, [onUpdateMessage]);

  const handleSendFile = async (file: File) => {
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("text", "");
      if (replyTo) { formData.append("replyToId", replyTo.id); setReplyTo(null); }
      const message = await messagesApi.send(chat.id, formData);
      onAddMessage(message);
    } catch (err) { console.error("Failed to send file:", err); }
  };
  const handleSendVoice = async (blob: Blob) => {
    try {
      const formData = new FormData();
      formData.append("file", blob, "voice.webm");
      formData.append("text", "");
      formData.append("type", "audio");
      const message = await messagesApi.send(chat.id, formData);
      onAddMessage(message);
    } catch (err) { console.error("Failed to send voice:", err); }
  };
  const handleReact = async (messageId: string, emoji: string) => {
    const updated = await messagesApi.react(messageId, emoji);
    onUpdateReaction(updated);
  };
  const handleDelete = async (messageId: string, mode: "everyone" | "me") => { emitDeleteMessage(chat.id, messageId, mode); };
  const handleStar = async (messageId: string) => {
    const result = await messagesApi.star(messageId);
    setStarredIds((prev) => {
      const next = new Set(prev);
      if (result.starred) next.add(messageId); else next.delete(messageId);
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
    if (!q.trim()) { setSearchResults([]); setIsSearching(false); return; }
    setIsSearching(true);
    try {
      const results = await messagesApi.list(chat.id, q);
      setSearchResults(results);
      if (results.length > 0) setSearchResultIndex(0);
    } catch {}
    setIsSearching(false);
  };
  const handleSendLocation = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude, label: "Current Location" };
        sendMessage({ chatId: chat.id, text: "", locationData: JSON.stringify(loc) });
      },
      () => {}
    );
  };
  const handleSendContact = async () => {
    try {
      const users = await chatsApi.users();
      const contact = users[0];
      if (!contact) return;
      const contactData = { name: contact.username, phone: contact.phone || "" };
      sendMessage({ chatId: chat.id, text: "", contactData: JSON.stringify(contactData) });
    } catch {}
  };
  const handleExport = async () => {
    setShowChatMenu(false); setExporting(true);
    try {
      const data = await messagesApi.exportChat(chat.id);
      const chatName = getChatName();
      const lines: string[] = [`Chat export: ${chatName}`, `Exported on: ${new Date().toLocaleString()}`, ""];
      for (const msg of data) {
        const date = new Date(msg.createdAt);
        const dateStr = date.toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "numeric" });
        const timeStr = date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true });
        const sender = msg.sender?.username || "Unknown";
        const text = msg.text || `[${msg.type}]`;
        lines.push(`[${dateStr}, ${timeStr}] ${sender}: ${text}`);
      }
      const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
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
    try { await chatsApi.mute(chat.id, next); } catch {}
  };
  const otherUser = !chat.isGroup ? chat.members.find((m) => m.id !== user?.id) : null;
  const isBlocked = !!otherUser && blockedIds.has(otherUser.id);
  const handleBlockToggle = async () => {
    setShowChatMenu(false);
    if (!otherUser) return;
    const next = new Set(blockedIds);
    if (next.has(otherUser.id)) next.delete(otherUser.id); else next.add(otherUser.id);
    setBlockedIds(next);
    try { await authApi.updateProfile({ blockedUsers: JSON.stringify(Array.from(next)) }); } catch {}
  };
  const openListMenu = async () => {
    try { setFoldersCache(await launchApi.getFolders()); } catch { setFoldersCache([]); }
    setShowListMenu(true);
  };
  const addToFolder = async (folder: any) => {
    setShowChatMenu(false); setShowListMenu(false);
    const ids: string[] = (folder.chats || []).map((c: any) => c.chatId);
    if (!ids.includes(chat.id)) ids.push(chat.id);
    try { await launchApi.updateFolder(folder.id, folder.name, folder.emoji, ids); } catch {}
  };
  const createListForChat = async () => {
    setShowChatMenu(false); setShowListMenu(false);
    const name = window.prompt("New list name");
    if (!name) return;
    try { await launchApi.createFolder(name, "📁", [chat.id]); } catch {}
  };
  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  };
  const exitSelectMode = () => { setSelectMode(false); setSelectedIds(new Set()); };
  const handleBulkDelete = async () => {
    for (const id of selectedIds) { try { await messagesApi.delete(id, "me"); } catch {} }
    exitSelectMode();
    window.location.reload();
  };
  const handleClearChat = async () => {
    setShowChatMenu(false);
    if (!window.confirm("Clear all messages in this chat?")) return;
    try { await messagesApi.clearChat(chat.id); window.location.reload(); } catch {}
  };
  const handleDeleteChat = async () => {
    setShowChatMenu(false);
    if (!window.confirm(`Delete chat with ${getChatName()}?`)) return;
    try { await chatsApi.deleteChat(chat.id); window.location.href = "/chat"; } catch {}
  };
  const scrollToMessage = (msgId: string) => {
    setHighlightedMsgId(msgId);
    setTimeout(() => setHighlightedMsgId(null), 2000);
    document.getElementById(`msg-${msgId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const navigateSearchResult = (direction: "up" | "down") => {
    if (searchResults.length === 0) return;
    let next: number;
    if (direction === "down") next = searchResultIndex < searchResults.length - 1 ? searchResultIndex + 1 : 0;
    else next = searchResultIndex > 0 ? searchResultIndex - 1 : searchResults.length - 1;
    setSearchResultIndex(next);
    scrollToMessage(searchResults[next].id);
  };
  const getChatName = () => {
    if (chat.name) return chat.name;
    const other = chat.members.find((m) => m.id !== user?.id);
    let nick: Record<string, string> = {};
    try { nick = typeof user?.nicknames === "string" ? JSON.parse(user.nicknames || "{}") : (user as any)?.nicknames || {}; } catch {}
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
  const typingText = typingUsers.size > 0 ? `${Array.from(typingUsers.values()).join(", ")} typing` : "";
  const formatDateSep = (dateStr: string) => {
    const d = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - new Date(d.toDateString()).getTime();
    const today = new Date(now.toDateString()).getTime();
    const msgDay = new Date(d.toDateString()).getTime();
    if (msgDay === today) return "Today";
    if (msgDay === today - 86400000) return "Yesterday";
    return d.toLocaleDateString(undefined, { month: "long", day: "numeric", year: d.getFullYear() !== now.getFullYear() ? "numeric" : undefined });
  };

  return (
    <div className="flex-1 h-full min-h-0 max-h-full flex flex-col bg-[#050508] relative overflow-hidden">
      {/* Subtle background */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute inset-0 bg-gradient-to-b from-white/[0.02] via-transparent to-transparent" />
        <div className="absolute inset-0 opacity-[0.03]" style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")` }} />
      </div>
      {chat.wallpaper && <div className="absolute inset-0 opacity-20" style={{ backgroundImage: `url(${chat.wallpaper})`, backgroundSize: "cover", backgroundPosition: "center" }} />}

      {/* Header */}
      <div className="relative z-30 flex items-center justify-between px-3 sm:px-4 py-3 border-b border-white/[0.06] bg-[#050508]/80 backdrop-blur-xl">
        <div className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer group" onClick={() => { if (chat.isGroup) onOpenGroupInfo(); else setShowContactInfo(!showContactInfo); }}>
          {onBack && (
            <button onClick={(e) => { e.stopPropagation(); onBack(); }} className="md:hidden w-8 h-8 -ml-1 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/60">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
            </button>
          )}
          <div className="relative flex-shrink-0">
            <div className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold text-white overflow-hidden border border-white/10 shadow-sm ${chat.isGroup ? "bg-gradient-to-br from-violet-500 to-indigo-600" : "bg-gradient-to-br from-emerald-500 to-teal-600"}`}>
              {chat.isGroup ? (
                chat.avatar ? <img src={chat.avatar} alt="" className="w-full h-full object-cover" /> : getChatName().charAt(0).toUpperCase()
              ) : (() => {
                const other = chat.members.find((m) => m.id !== user?.id);
                return other?.avatar ? <img src={other.avatar} alt="" className="w-full h-full object-cover" /> : getChatName().charAt(0).toUpperCase();
              })()}
            </div>
            {!chat.isGroup && <span className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#050508] ${chat.members.find((m) => m.id !== user?.id)?.online ? "bg-emerald-500" : "bg-white/20"}`} />}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-white font-medium text-[15px] leading-none truncate group-hover:text-white transition-colors">{getChatName()}</h2>
            <p className="text-xs mt-0.5 truncate">
              {typingText ? (
                <span className="text-emerald-400 font-medium">{typingText}<span className="inline-flex ml-1 gap-0.5"><span className="w-1 h-1 rounded-full bg-emerald-400 animate-bounce [animation-delay:0ms]" /><span className="w-1 h-1 rounded-full bg-emerald-400 animate-bounce [animation-delay:150ms]" /><span className="w-1 h-1 rounded-full bg-emerald-400 animate-bounce [animation-delay:300ms]" /></span></span>
              ) : (
                <span className="text-white/40">{getOnlineStatus()}</span>
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
          {nudgeTokens !== null && <span className="hidden sm:flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400">🔔 {nudgeTokens}</span>}
          <Tooltip content="Search messages" side="bottom"><button onClick={() => setShowSearch(!showSearch)} aria-label="Search messages" className={`w-9 h-9 md:w-8 md:h-8 rounded-full border flex items-center justify-center transition-all hover:scale-[1.03] active:scale-[0.96] ${showSearch ? "bg-white text-black border-white" : "bg-white/[0.06] border-white/10 text-white/60 hover:text-white hover:bg-white/10"}`}>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
          </button></Tooltip>
          {!chat.isGroup ? (
            <>
              <Tooltip content="Voice call" side="bottom"><button onClick={() => onOpenCall("voice")} aria-label="Voice call" className="w-9 h-9 md:w-8 md:h-8 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition-all hover:scale-[1.03] active:scale-[0.96]">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" /></svg>
              </button></Tooltip>
              <Tooltip content="Video call" side="bottom"><button onClick={() => onOpenCall("video")} aria-label="Video call" className="w-9 h-9 md:w-8 md:h-8 rounded-full bg-emerald-500 text-white flex items-center justify-center hover:bg-emerald-600 shadow-sm transition-all hover:scale-[1.03] active:scale-[0.96]">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
              </button></Tooltip>
            </>
          ) : (
            <Tooltip content="Group info" side="bottom"><button onClick={onOpenGroupInfo} aria-label="Group info" className="w-9 h-9 md:w-8 md:h-8 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/60 hover:text-white hover:scale-[1.03] active:scale-[0.96] transition-all">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
            </button></Tooltip>
          )}
          <Tooltip content={encryptionOn ? "End-to-end encrypted" : "Enable encryption"} side="bottom"><button onClick={(e) => { e.stopPropagation(); toggleEncryption(); }} className={`w-9 h-9 md:w-8 md:h-8 rounded-full border flex items-center justify-center transition-colors ${encryptionOn ? "bg-emerald-500/15 border-emerald-500/20 text-emerald-400" : "bg-white/[0.06] border-white/10 text-white/30 hover:text-white/60"}`} title={encryptionOn ? "Encrypted" : "Enable encryption"}>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={encryptionOn ? "M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" : "M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z"} /></svg>
          </button></Tooltip>
          <div className="relative" ref={chatMenuRef}>
            <button onClick={(e) => { e.stopPropagation(); setShowChatMenu(!showChatMenu); }} className="w-9 h-9 md:w-8 md:h-8 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/60 hover:text-white">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 5v.01M12 12v.01M12 19v.01" /></svg>
            </button>
            {showChatMenu && (
              <div className="absolute right-0 top-full mt-2 w-60 bg-[#141418]/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl py-1.5 z-30 max-h-[70vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                <button onClick={() => { setShowChatMenu(false); if (chat.isGroup) onOpenGroupInfo(); else setShowContactInfo(true); }} className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>
                  {chat.isGroup ? "Group info" : "Contact info"}
                </button>
                <button onClick={() => { setShowChatMenu(false); setShowSearch(true); }} className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
                  Search
                </button>
                <button onClick={() => { setShowChatMenu(false); setSelectMode(true); setSelectedIds(new Set()); }} className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg>
                  Select messages
                </button>
                <div className="h-px bg-white/[0.06] my-1" />
                <button onClick={() => { setShowChatMenu(false); handleMuteToggle(); }} className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1h6z" /></svg>
                  Mute notifications
                  {contactMuted && <span className="ml-auto text-emerald-400">✓</span>}
                </button>
                <button onClick={() => { setShowChatMenu(false); setShowTemporalZone(true); }} className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg> Disappearing messages
                  <span className="ml-auto text-xs text-white/30">{chat.temporalZone || "off"}</span>
                </button>
                <button onClick={() => { setShowChatMenu(false); setShowEphemeral(true); }} className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-emerald-500/10 border border-emerald-500/20 text-sm text-emerald-300 text-left">
                  <span className="w-4 h-4 rounded-full bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-[10px]">?</span> Ephemeral Zone (No Trace)
                  <span className="ml-auto text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/20">ONION</span>
                </button>
                <div className="h-px bg-white/[0.06] my-1" />
                {!showListMenu ? (
                  <button onClick={openListMenu} className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M3 14h18m-9-4v8m-7 0h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                    Add to list
                    <svg className="ml-auto w-3.5 h-3.5 text-white/30" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                  </button>
                ) : (
                  <>
                    <div className="px-3 pt-1.5 pb-1 text-[11px] uppercase tracking-wider text-white/30">Add to list</div>
                    {foldersCache.map((f) => (
                      <button key={f.id} onClick={() => addToFolder(f)} className="w-full px-3 py-2 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left">
                        <span>{f.emoji || "📁"}</span> {f.name}
                        {(f.chats || []).some((c: any) => c.chatId === chat.id) && <span className="ml-auto text-emerald-400">✓</span>}
                      </button>
                    ))}
                    <button onClick={createListForChat} className="w-full px-3 py-2 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-emerald-400 text-left">
                      + New list
                    </button>
                    <button onClick={() => setShowListMenu(false)} className="w-full px-3 py-2 text-xs text-white/40 text-left hover:text-white/70">← Back</button>
                  </>
                )}
                <button onClick={handleExport} disabled={exporting} className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left">
                  {exporting ? <span className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" /> : <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>}
                  {exporting ? "Exporting…" : "Export chat"}
                </button>
                {(onBack || onClose) && (
                  <button onClick={() => { setShowChatMenu(false); if (onClose) onClose(); else onBack!(); }} className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                    Close chat
                  </button>
                )}
                <div className="h-px bg-white/[0.06] my-1" />
                <button onClick={() => { setShowChatMenu(false); setShowMoodMenu(!showMoodMenu); }} className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left">
                  <span>🎭</span> Mood sync {mood ? <span className="ml-auto text-xs text-violet-300">{mood}</span> : null}
                </button>
                <div className="h-px bg-white/[0.06] my-1" />
                <button onClick={() => { setShowChatMenu(false); setShowGhost(true); }} className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left">
                  <span>👻</span> Ghost Mode
                </button>
                <button onClick={async () => { setShowChatMenu(false); try { await chatExtrasApi.archive(chat.id, !(chat as any).myArchived); window.location.reload(); } catch {} }} className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.06] text-sm text-white/80 text-left">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" /></svg>
                  {(chat as any).myArchived ? "Unarchive chat" : "Archive chat"}
                </button>
                <div className="h-px bg-white/[0.06] my-1" />
                {!chat.isGroup && otherUser && (
                  <button onClick={handleBlockToggle} className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-red-500/10 text-sm text-red-400 text-left">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" /></svg>
                    {isBlocked ? `Unblock ${otherUser.username}` : `Block ${otherUser.username}`}
                  </button>
                )}
                <button onClick={handleClearChat} className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-red-500/10 text-sm text-red-400 text-left">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                  Clear chat
                </button>
                <button onClick={handleDeleteChat} className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-red-500/10 text-sm text-red-400 text-left">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 13h6m-3-3v6m-9 1V7a2 2 0 012-2h6l2 2h6a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" /></svg>
                  Delete chat
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {showSearch && (
        <div className="relative z-10 px-3 py-2.5 bg-[#050508]/80 backdrop-blur-xl border-b border-white/[0.06] flex items-center gap-2">
          <div className="flex-1 relative">
            <svg className="w-4 h-4 text-white/30 absolute left-3 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
            <input type="text" value={searchQuery} onChange={(e) => { setSearchResultIndex(-1); handleSearch(e.target.value); }} placeholder="Search in conversation" autoFocus className="w-full pl-9 pr-3 py-2 bg-white/[0.06] border border-white/[0.08] rounded-full text-sm text-white placeholder:text-white/30 focus:outline-none focus:bg-white/[0.08] focus:border-white/15" />
          </div>
          {searchQuery && (<span className="text-xs text-white/40 tabular-nums">{searchResults.length ? `${searchResultIndex + 1}/${searchResults.length}` : "0/0"}</span>)}
          {searchResults.length > 0 && (
            <>
              <button onClick={() => navigateSearchResult("up")} className="w-7 h-7 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/60 hover:text-white"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" /></svg></button>
              <button onClick={() => navigateSearchResult("down")} className="w-7 h-7 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/60 hover:text-white"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg></button>
            </>
          )}
          {isSearching && <span className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />}
          <button onClick={() => { setShowSearch(false); setSearchQuery(""); setSearchResults([]); }} className="text-xs text-white/50 hover:text-white px-2">Cancel</button>
        </div>
      )}

      {chat.pinnedMessage && !searchQuery && (
        <div className="relative z-10 mx-3 mt-2 p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/15 flex items-center gap-2.5 cursor-pointer hover:bg-amber-500/[0.12] transition-colors" onClick={() => scrollToMessage(chat.pinnedMessageId!)}>
          <span className="w-7 h-7 rounded-full bg-amber-500/15 border border-amber-500/20 flex items-center justify-center flex-shrink-0"><svg className="w-3.5 h-3.5 text-amber-400" fill="currentColor" viewBox="0 0 24 24"><path d="M16,12V4H17V2H7V4H8V12L6,14V16H11.2V22H12.8V16H18V14L16,12Z" /></svg></span>
          <div className="min-w-0 flex-1"><p className="text-xs font-medium text-amber-300 truncate">{chat.pinnedMessage.sender?.username}: {chat.pinnedMessage.text || "Media"}</p><p className="text-[11px] text-amber-300/60">Pinned • tap to jump</p></div>
          <svg className="w-4 h-4 text-amber-400/40" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
        </div>
      )}

      <div ref={scrollRef} onScroll={handleScroll} className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-4 py-4" style={{ ...(chat.wallpaper ? { backgroundColor: "rgba(0,0,0,0.35)" } : {}), paddingBottom: `${keyboardHeight}px` }}>
        {displayMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-16">
            <div className="w-20 h-20 rounded-full bg-white/[0.04] border border-white/[0.06] flex items-center justify-center mb-4">
              <svg className="w-8 h-8 text-white/20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
            </div>
            <p className="text-white font-medium text-sm">{searchQuery ? "No results" : `Chat with ${getChatName()}`}</p>
            <p className="text-white/30 text-xs mt-1 max-w-[260px]">{searchQuery ? `No messages match "${searchQuery}"` : "Messages are end-to-end encrypted. Send a message to start."}</p>
          </div>
        ) : (
          <>
            {displayMessages.map((msg, index) => {
              const prev = displayMessages[index - 1];
              const next = displayMessages[index + 1];
              const isGroupedWithPrevious = !!prev && prev.senderId === msg.senderId && new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60 * 1000;
              const isGroupedWithNext = !!next && next.senderId === msg.senderId && new Date(next.createdAt).getTime() - new Date(msg.createdAt).getTime() < 5 * 60 * 1000;
              const showDateSep = !prev || new Date(prev.createdAt).toDateString() !== new Date(msg.createdAt).toDateString();
              return (
                <div key={msg.id}>
                  {showDateSep && <div className="flex justify-center my-4"><span className="px-3 py-1 rounded-full bg-white/[0.06] border border-white/[0.06] backdrop-blur text-[11px] font-medium tracking-wide text-white/50">{formatDateSep(msg.createdAt)}</span></div>}
                  <div id={`msg-${msg.id}`} className={`relative ${selectMode ? "cursor-pointer" : ""}`}>
                    {selectMode && (
                      <>
                        <div className="absolute inset-0 z-10" onClick={() => toggleSelect(msg.id)} />
                        <button onClick={() => toggleSelect(msg.id)} className={`absolute left-0 top-1/2 -translate-y-1/2 z-20 w-5 h-5 rounded-full border flex items-center justify-center ${selectedIds.has(msg.id) ? "bg-emerald-500 border-emerald-500" : "bg-white/[0.06] border-white/20"}`}>
                          {selectedIds.has(msg.id) && <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>}
                        </button>
                      </>
                    )}
                    <MessageBubble message={msg} isOwn={msg.senderId === user?.id} onReact={handleReact} onDelete={handleDelete} onForward={onForward} onStar={handleStar} onReply={(m) => setReplyTo(m)} onPin={handlePin} onBranch={(msgId) => setShowBranch(msgId)} onNudge={(senderId) => handleNudge(senderId)} onSaved={(msgId) => handleSave(msgId)} onTranslate={(msgId) => handleTranslate(msgId)} onSelfDestruct={(msgId) => handleSelfDestruct(msgId)} onEdit={handleEdit} isSaved={savedIds.has(msg.id)} showSender={chat.isGroup} searchHighlight={searchQuery || null} isPinned={chat.pinnedMessageId === msg.id} isStarred={starredIds.has(msg.id)} decryptedText={decryptedTexts[msg.id]} temporalZone={chat.temporalZone} onSenderTap={(sender) => { const full = chat.members.find((m) => m.id === sender.id); if (full) onOpenProfile?.(full); }} isHighlighted={highlightedMsgId === msg.id} isFirstInGroup={!isGroupedWithPrevious} isLastInGroup={!isGroupedWithNext} />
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
        <button onClick={() => scrollRef.current?.scrollTo({ top: 99999, behavior: "smooth" })} className="absolute z-20 bottom-20 right-4 w-9 h-9 rounded-full bg-[#1a1a1e] border border-white/10 shadow-xl flex items-center justify-center text-white/70 hover:text-white">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m-7-7 7-7" /></svg>
        </button>
      )}

      {showMoodMenu && (
        <div className="absolute z-30 bottom-[76px] left-3 right-3 sm:left-auto sm:right-16 sm:w-72 bg-[#141418]/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl p-3" onClick={(e) => e.stopPropagation()}>
          <p className="text-white/50 text-[11px] uppercase tracking-wider mb-2">Mood sync — everyone in this chat sees it</p>
          <div className="grid grid-cols-4 gap-2">
            {[["study", "📚"], ["party", "🎉"], ["chill", "😌"], ["focus", "🎯"], ["love", "❤️"], ["gaming", "🎮"], ["movie", "🎬"], ["coffee", "☕"]].map(([id, emoji]) => (
              <button key={id} onClick={() => { setMood(id); getSocket()?.emit("mood-sync", { chatId: chat.id, mood: id }); setShowMoodMenu(false); }} className={`py-2.5 rounded-xl text-lg transition-colors ${mood === id ? "bg-violet-600/40 border border-violet-500/50" : "bg-white/[0.05] hover:bg-white/[0.09]"}`} title={id}>{emoji}</button>
            ))}
          </div>
          {mood && <button onClick={() => { setMood(null); setShowMoodMenu(false); }} className="mt-2 text-xs text-white/40 hover:text-white/70">Clear mood</button>}
        </div>
      )}

      {showContactInfo && !chat.isGroup && (() => {
        const other = chat.members.find((m) => m.id !== user?.id);
        if (!other) return null;
        return (
          <div className="absolute inset-0 z-20 bg-[#050508] flex flex-col overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="px-4 py-3 border-b border-white/[0.06] bg-[#050508]/80 backdrop-blur-xl flex items-center gap-3 sticky top-0">
              <button onClick={() => setShowContactInfo(false)} className="w-9 h-9 md:w-8 md:h-8 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/60"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button>
              <h2 className="text-white font-medium text-sm">Contact info</h2>
            </div>
            <div className="p-6 text-center border-b border-white/[0.06]">
              <div className="w-24 h-24 mx-auto rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-2xl font-bold text-white overflow-hidden border border-white/10 shadow-lg">{other.avatar ? <img src={other.avatar} alt="" className="w-full h-full object-cover" /> : other.username.charAt(0).toUpperCase()}</div>
              <h3 className="text-white font-semibold text-lg mt-3">{other.username}</h3>
              {(other as any).customStatus && <p className="text-violet-300/80 text-sm mt-1 italic">"{(other as any).customStatus}"</p>}
              {other.phone && <p className="text-white/50 text-sm mt-1">{other.phone}</p>}
              <p className={`text-xs mt-1 px-2.5 py-1 rounded-full inline-flex border ${other.online ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400" : "bg-white/[0.04] border-white/10 text-white/40"}`}>{other.online ? "● Online" : formatLastSeen(other.lastSeen)}</p>
            </div>
            <div className="p-3 grid grid-cols-4 gap-2 border-b border-white/[0.06]">
              {[
                { k: "Media", icon: "M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14" },
                { k: "Links", icon: "M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" },
                { k: "Docs", icon: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" },
                { k: "Starred", icon: "M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" },
              ].map((b) => (
                <button key={b.k} className="flex flex-col items-center gap-1.5 p-3 rounded-2xl bg-white/[0.04] border border-white/[0.06] hover:bg-white/[0.06] transition-colors">
                  <svg className="w-5 h-5 text-white/60" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={b.icon} /></svg>
                  <span className="text-[11px] text-white/60">{b.k}</span>
                </button>
              ))}
            </div>
            <div className="px-3 py-2 space-y-1">
              <button onClick={() => { const n = window.prompt(`Nickname for ${other.username}`, ""); if (n !== null) { chatExtrasApi.setNickname(other.id, n).catch(() => {}); window.location.reload(); } }} className="w-full text-left px-3 py-2.5 rounded-xl text-sm text-white/80 hover:bg-white/[0.04]">✏️ Set nickname</button>
              <button onClick={handleMuteToggle} className="w-full flex items-center justify-between p-3 rounded-2xl hover:bg-white/[0.04] border border-transparent hover:border-white/[0.06] transition-colors">
                <span className="text-sm text-white">Mute notifications</span>
                <span className={`w-10 h-5 rounded-full relative transition-colors ${contactMuted ? "bg-white" : "bg-white/15"}`}><span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${contactMuted ? "left-5 bg-black" : "left-0.5"}`} style={{ background: contactMuted ? "black" : "white" }} /></span>
              </button>
              <div className="h-px bg-white/[0.06] my-1" />
              <button className="w-full text-left px-3 py-2.5 rounded-xl text-sm text-red-400 hover:bg-red-500/10">Block {other.username}</button>
              <button className="w-full text-left px-3 py-2.5 rounded-xl text-sm text-red-400 hover:bg-red-500/10">Report contact</button>
            </div>
          </div>
        );
      })()}

      {showBranch && <BranchPanel chatId={chat.id} parentMessageId={showBranch} onClose={() => setShowBranch(null)} onMerge={(msg) => { onAddMessage(msg); setShowBranch(null); }} />}
      {showTemporalZone && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => setShowTemporalZone(false)}>
          <div onClick={(e) => e.stopPropagation()} className="bg-[#141418]/95 backdrop-blur-xl border border-white/10 rounded-2xl p-4 shadow-2xl">
            <TemporalZone chatId={chat.id} currentZone={chat.temporalZone || "permanent"} onUpdate={(zone) => { if (onChatUpdate) onChatUpdate({ ...chat, temporalZone: zone } as Chat); setShowTemporalZone(false); }} />
          </div>
        </div>
      )}
      {showEphemeral && (
        <EphemeralZoneOverlay chatId={chat.id} myAlias={user?.username ? `${user.username}_${Math.floor(Math.random()*99)}` : "Anon"} onClose={() => setShowEphemeral(false)} />
      )}

      {showGhost && (
        <div className="absolute inset-0 z-40 bg-[#050508] flex flex-col" onClick={(e) => e.stopPropagation()}>
          <GhostChat onClose={() => setShowGhost(false)} />
        </div>
      )}

      {selectMode && (
        <div className="relative z-10 flex-shrink-0 flex items-center justify-between px-4 py-2.5 border-t border-white/[0.06] bg-[#0a0a0e]/95 backdrop-blur-xl">
          <button onClick={exitSelectMode} className="text-sm text-white/60 hover:text-white">Cancel</button>
          <span className="text-xs text-white/40 tabular-nums">{selectedIds.size} selected</span>
          <button onClick={handleBulkDelete} disabled={selectedIds.size === 0} className="text-sm text-red-400 disabled:text-white/20 hover:text-red-300">Delete for me</button>
        </div>
      )}

      {smartReplies.length > 0 && !editingMessage && (
        <div className="relative z-10 flex-shrink-0 flex gap-2 px-3 py-2 overflow-x-auto border-t border-white/[0.04] bg-[#050508]/80 backdrop-blur-xl">
          <span className="text-[11px] text-violet-400 self-center flex-shrink-0">🧠</span>
          {smartReplies.map((s, i) => (
            <button key={i} onClick={() => handleSendText(s)} className="flex-shrink-0 px-3 py-1.5 rounded-full text-xs bg-white/[0.06] border border-white/10 text-white/70 hover:bg-white/[0.12] hover:text-white transition-colors">{s}</button>
          ))}
        </div>
      )}

      <div className="relative z-10 flex-shrink-0 border-t border-white/[0.06] bg-[#050508]/90 backdrop-blur-xl">
        <MessageInput onSendText={editingMessage ? handleSaveEdit : handleSendText} onSendFile={handleSendFile} onSendVoice={handleSendVoice} onSendLocation={handleSendLocation} onSendContact={handleSendContact} onTyping={() => emitTyping(chat.id, user?.username || "")} onStopTyping={() => emitStopTyping(chat.id)} replyTo={editingMessage ? null : replyTo} onCancelReply={() => setReplyTo(null)} initialText={editingMessage?.text || undefined} editing={!!editingMessage} onCancelEdit={() => setEditingMessage(null)} currentUserId={user?.id} members={chat.members.map((m) => ({ id: m.id, username: m.username, avatar: m.avatar }))} chatId={chat.id} />
      </div>
    </div>
  );
}
