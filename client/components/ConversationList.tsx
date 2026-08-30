"use client";

import { useState } from "react";
import { Chat, User, StatusGroup } from "@/lib/types";
import { useAuth } from "@/hooks/useAuth";
import UserProfileModal from "./UserProfileModal";
import GhostModeButton from "./GhostModeButton";
import Tooltip from "./ui/Tooltip";

interface ConversationListProps {
  chats: Chat[];
  users: User[];
  activeChat: Chat | null;
  onSelectChat: (chat: Chat) => void;
  onSelectUser: (user: User) => void;
  onNewChat: () => void;
  onOpenGhost?: (roomId: string, code: string) => void;
  onNewBroadcast?: () => void;
  onOpenSaved?: () => void;
  onOpenFolders?: () => void;
  activeFolder?: string | null;
  folders?: { id: string; name: string; emoji?: string }[];
  onSelectFolder?: (id: string | null) => void;
  typingUsers?: Record<string, { userId: string; username: string }>;
  statusGroups?: StatusGroup[];
  broadcastLists?: any[];
}

export default function ConversationList({
  chats,
  users,
  activeChat,
  onSelectChat,
  onSelectUser,
  onNewChat,
  onOpenGhost,
  onNewBroadcast,
  onOpenSaved,
  onOpenFolders,
  activeFolder,
  folders = [],
  onSelectFolder,
  typingUsers = {},
  statusGroups = [],
  broadcastLists = [],
}: ConversationListProps) {
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"chats" | "users">("chats");
  const [chatFilter, setChatFilter] = useState<"all" | "unread" | "groups" | "archived">("all");
  const [profileUser, setProfileUser] = useState<User | null>(null);

  const statusUserIds = new Set(statusGroups.map((g) => g.userId));

  const filteredChats = chats.filter((c) =>
    c.name?.toLowerCase().includes(search.toLowerCase()) ||
    c.members.some((m) => m.username.toLowerCase().includes(search.toLowerCase()))
  );

  const matchingChats = filteredChats.filter((chat) => {
    const isArchived = (chat as any).myArchived === true;
    if (chatFilter === "archived") return isArchived;
    if (isArchived) return false;
    if (chatFilter === "unread") return (chat.unreadCount || 0) > 0;
    if (chatFilter === "groups") return chat.isGroup;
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

  const filteredUsers = users.filter((u) => u.username.toLowerCase().includes(search.toLowerCase()));
  const unreadCount = chats.filter((chat) => (chat.unreadCount || 0) > 0).length;
  const groupCount = chats.filter((chat) => chat.isGroup).length;

  const getChatName = (chat: Chat) => {
    if (chat.name) return chat.name;
    const other = chat.members.find((m) => m.id !== user?.id);
    return other?.username || "Unknown";
  };
  const getChatAvatar = (chat: Chat) => {
    if (chat.avatar) return chat.avatar;
    if (!chat.isGroup) {
      const other = chat.members.find((m) => m.id !== user?.id);
      return other?.avatar || "";
    }
    return "";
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
    if (chat.isGroup && msg.sender?.id !== user?.id) {
      const prefix = msg.text ? `${msg.text}` : msg.type === "image" ? "📷 Photo" : msg.type === "video" ? "🎬 Video" : msg.type === "audio" ? "🎤 Audio" : msg.type === "file" ? "📄 File" : "Message";
      return `${msg.sender?.username?.split(" ")[0] || "Someone"}: ${prefix}`;
    }
    if (msg.text) return msg.text;
    if (msg.type === "image") return "📷 Photo";
    if (msg.type === "video") return "🎬 Video";
    if (msg.type === "audio") return "🎤 Audio";
    if (msg.type === "file") return "📄 File";
    if (msg.type === "poll") return "📊 Poll";
    if (msg.type === "location") return "📍 Location";
    if (msg.type === "contact") return "👤 Contact";
    return "Message";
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

  return (
    <>
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <div className="px-4 pt-4 pb-3 border-b border-white/[0.06] bg-[#050508]/80 backdrop-blur-xl">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[18px] font-semibold tracking-tight text-white">Chats</h2>
              <p className="text-xs text-white/40 mt-0.5">{tab === "chats" ? `${sortedChats.length} conversations` : `${filteredUsers.length} contacts`}</p>
            </div>
            <div className="flex items-center gap-1.5">
              {onOpenGhost && (
                <Tooltip content="Ghost Mode — anonymous room" side="bottom">
                  <div>
                    <GhostModeButton onOpen={onOpenGhost} />
                  </div>
                </Tooltip>
              )}
              {onNewBroadcast && (
                <Tooltip content="New broadcast" side="bottom">
                  <button onClick={onNewBroadcast} aria-label="New broadcast" className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 active:scale-[0.96] transition-all hover:scale-[1.03]">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" /></svg>
                  </button>
                </Tooltip>
              )}
              <Tooltip content="New chat" side="bottom">
                <button onClick={onNewChat} aria-label="New chat" className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center hover:bg-white/90 active:scale-[0.96] transition-all shadow-sm hover:scale-[1.03]">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
                </button>
              </Tooltip>
            </div>
          </div>

          <div className="relative mt-3">
            <svg className="w-4 h-4 text-white/30 absolute left-3.5 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
            <input type="text" placeholder="Search or start new chat" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full bg-white/[0.06] border border-white/[0.08] text-white text-sm pl-10 pr-4 py-2.5 rounded-2xl placeholder:text-white/30 shadow-inner shadow-black/10 focus:outline-none focus:bg-white/[0.08] focus:border-white/15 transition-colors" />
          </div>

          <div className="mt-3 flex gap-1.5 overflow-x-auto scrollbar-none">
            {([
              { id: "all", label: "All", count: chats.filter((c) => !(c as any).myArchived).length },
              { id: "unread", label: "Unread", count: unreadCount },
              { id: "groups", label: "Groups", count: groupCount },
              { id: "archived", label: "📦 Archived", count: chats.filter((c) => (c as any).myArchived).length },
            ] as const).map((filter) => (
              <button key={filter.id} onClick={() => { setTab("chats"); setChatFilter(filter.id); }} className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-medium whitespace-nowrap transition-all active:scale-[0.98] ${tab === "chats" && chatFilter === filter.id ? "bg-white text-black border-white shadow-sm" : "bg-white/[0.04] border-white/[0.06] text-white/55 hover:bg-white/[0.08] hover:text-white"}`}>
                {filter.label}
                {filter.id !== "all" && filter.count > 0 && <span className={`min-w-4 h-4 px-1 rounded-full flex items-center justify-center text-[9px] ${tab === "chats" && chatFilter === filter.id ? "bg-black/10" : "bg-white/10 text-white/60"}`}>{filter.count}</span>}
              </button>
            ))}
            <button onClick={() => setTab("users")} className={`px-3.5 py-1.5 rounded-full border text-xs font-medium whitespace-nowrap transition-all active:scale-[0.98] ${tab === "users" ? "bg-white text-black border-white shadow-sm" : "bg-white/[0.04] border-white/[0.06] text-white/55 hover:bg-white/[0.08] hover:text-white"}`}>Contacts</button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto">
          {tab === "chats" ? (
            <>
              {onOpenSaved && (
                <button onClick={onOpenSaved} className="w-full px-3 py-1.5 text-left group">
                  <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-gradient-to-br from-emerald-500/10 to-teal-600/10 border border-emerald-500/10 group-hover:border-emerald-500/20 group-hover:bg-emerald-500/[0.12] transition-colors">
                    <div className="w-11 h-11 rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center flex-shrink-0 shadow-sm">
                      <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" /></svg>
                    </div>
                    <div className="flex-1 min-w-0"><p className="text-sm font-medium text-white">Saved Messages</p><p className="text-xs text-white/40">Your private notes</p></div>
                    <svg className="w-4 h-4 text-white/20 group-hover:text-white/40" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                  </div>
                </button>
              )}

              {folders.length > 0 && (
                <div className="flex gap-1.5 px-3 py-2 overflow-x-auto scrollbar-none">
                  <button onClick={() => onSelectFolder?.(null)} className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap border transition-colors ${!activeFolder ? "bg-white text-black border-white" : "bg-white/[0.06] text-white/60 border-white/10 hover:bg-white/10 hover:text-white"}`}>All</button>
                  {folders.map((f) => (
                    <button key={f.id} onClick={() => onSelectFolder?.(f.id)} className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap border transition-colors ${activeFolder === f.id ? "bg-white text-black border-white" : "bg-white/[0.06] text-white/60 border-white/10 hover:bg-white/10"}`}>{f.emoji || "📁"} {f.name}</button>
                  ))}
                  {onOpenFolders && (
                    <Tooltip content="Create folder" side="top">
                      <button onClick={onOpenFolders} aria-label="Create folder" className="w-7 h-7 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/40 hover:text-white hover:scale-[1.05] active:scale-[0.95] transition-all flex-shrink-0">
                        +
                      </button>
                    </Tooltip>
                  )}
                </div>
              )}

              {sortedChats.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
                  <div className="w-16 h-16 rounded-full bg-white/[0.04] border border-white/[0.06] flex items-center justify-center mb-3">
                    <svg className="w-7 h-7 text-white/20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
                  </div>
                  <p className="text-white text-sm font-medium">{search ? "No matches" : "No chats yet"}</p>
                  <p className="text-white/40 text-xs mt-1">{search ? "Try another search" : "Start a new conversation"}</p>
                </div>
              ) : (
                <>
                  {broadcastLists.map((bl: any) => (
                    <div key={bl.id} className="px-3 py-1.5">
                      <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-amber-500/[0.06] border border-amber-500/10">
                        <div className="w-11 h-11 rounded-full bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-white flex-shrink-0">
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" /></svg>
                        </div>
                        <div className="flex-1 min-w-0"><p className="text-sm font-medium text-white truncate">{bl.name}</p><p className="text-xs text-white/40">{bl.members?.length || 0} recipients • Broadcast</p></div>
                      </div>
                    </div>
                  ))}
                  {sortedChats.map((chat) => {
                    const typing = typingUsers[chat.id];
                    const muted = isMuted(chat);
                    const hasUnread = (chat.unreadCount || 0) > 0;
                    const hasPinned = !!chat.pinnedMessageId;
                    const hasDisappearing = !!chat.disappearingMessagesDuration && chat.disappearingMessagesDuration > 0;
                    const isActive = activeChat?.id === chat.id;
                    const otherUser = !chat.isGroup ? chat.members.find((m) => m.id !== user?.id) : null;
                    const hasStatus = otherUser && statusUserIds.has(otherUser.id);
                    return (
                      <button key={chat.id} onClick={() => onSelectChat(chat)} className="w-full px-3 py-1 text-left group active:scale-[0.99] transition-transform">
                        <div className={`flex items-center gap-3 p-2.5 rounded-2xl border transition-all ${isActive ? "bg-white text-black border-white shadow-sm" : "bg-transparent border-transparent hover:bg-white/[0.04] hover:border-white/[0.06]"}`}>
                          <div className="relative flex-shrink-0">
                            <div className={`w-11 h-11 rounded-full flex items-center justify-center text-sm font-bold overflow-hidden ${isActive ? "bg-black/10 text-black" : "bg-white/[0.06] border border-white/[0.08] text-white"} ${hasStatus ? "ring-2 ring-emerald-500 ring-offset-2 ring-offset-[#050508]" : ""}`}>
                              {getChatAvatar(chat) ? <img src={getChatAvatar(chat)} alt="" className="w-full h-full object-cover" /> : getChatName(chat).charAt(0).toUpperCase()}
                            </div>
                            {otherUser?.online && !isActive && <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-[#050508]" />}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5">
                              {hasPinned && <svg className={`w-3 h-3 flex-shrink-0 ${isActive ? "text-black/40" : "text-white/30"}`} fill="currentColor" viewBox="0 0 24 24"><path d="M16,12V4H17V2H7V4H8V12L6,14V16H11.2V22H12.8V16H18V14L16,12Z" /></svg>}
                              <span className={`text-sm font-medium truncate ${isActive ? "text-black" : hasUnread ? "text-white" : "text-white/90"}`}>{getChatName(chat)}</span>
                              {muted && <svg className={`w-3 h-3 flex-shrink-0 ${isActive ? "text-black/30" : "text-white/20"}`} fill="currentColor" viewBox="0 0 24 24"><path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z" /></svg>}
                              {chat.lastMessage && <span className={`text-[11px] ml-auto flex-shrink-0 ${isActive ? "text-black/40" : hasUnread ? "text-emerald-400" : "text-white/30"}`}>{formatTime(chat.lastMessage.createdAt)}</span>}
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <p className={`text-xs truncate flex-1 ${isActive ? "text-black/60" : hasUnread ? "text-white/70" : "text-white/40"}`}>
                                {typing ? <span className="inline-flex items-center gap-1 text-emerald-400 font-medium"><span>{typing.username} typing</span><span className="inline-flex items-end gap-0.5 h-3"><i className="w-1 h-1 rounded-full bg-current animate-bounce" /><i className="w-1 h-1 rounded-full bg-current animate-bounce [animation-delay:150ms]" /><i className="w-1 h-1 rounded-full bg-current animate-bounce [animation-delay:300ms]" /></span></span> : formatLastMessage(chat)}
                              </p>
                              <div className="flex items-center gap-1 ml-2 flex-shrink-0">
                                {hasDisappearing && <svg className={`w-3 h-3 ${isActive ? "text-black/30" : "text-white/20"}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}
                                {hasUnread && <span className={`min-w-[20px] h-5 px-1.5 rounded-full flex items-center justify-center text-[11px] font-bold shadow-sm ${isActive ? "bg-black text-white" : "bg-emerald-500 text-[#050508]"}`}>{chat.unreadCount! > 99 ? "99+" : chat.unreadCount}</span>}
                              </div>
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </>
              )}
            </>
          ) : (
            <div className="p-2 space-y-1">
              {filteredUsers.length === 0 ? (
                <p className="text-white/30 text-xs text-center py-8">No contacts found</p>
              ) : filteredUsers.map((u) => (
                <div key={u.id} className="flex items-center gap-2 group">
                  <button onClick={() => onSelectUser(u)} className="flex-1 flex items-center gap-3 p-2.5 rounded-2xl hover:bg-white/[0.04] border border-transparent hover:border-white/[0.06] text-left transition-colors">
                    <div className="relative">
                      <div className={`w-11 h-11 rounded-full flex items-center justify-center text-sm font-bold text-white overflow-hidden border ${statusUserIds.has(u.id) ? "border-emerald-500 ring-2 ring-emerald-500/20" : "border-white/10 bg-white/[0.06]"}`}>
                        {u.avatar ? <img src={u.avatar} alt="" className="w-full h-full object-cover" /> : u.username.charAt(0).toUpperCase()}
                      </div>
                      <span className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#050508] ${u.online ? "bg-emerald-500" : "bg-white/20"}`} />
                    </div>
                    <div className="flex-1 min-w-0"><p className="text-sm font-medium text-white">@{u.username}</p><p className={`text-xs ${u.online ? "text-emerald-400" : "text-white/40"}`}>{u.online ? "Online" : formatLastSeen(u.lastSeen)}</p></div>
                  </button>
                  <Tooltip content="View profile" side="left">
                    <button onClick={(e) => { e.stopPropagation(); setProfileUser(u); }} aria-label="View profile" className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/40 hover:text-white hover:bg-white/10 hover:scale-[1.05] active:scale-[0.95] transition-all mr-1">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>
                    </button>
                  </Tooltip>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {profileUser && <UserProfileModal user={profileUser} onClose={() => setProfileUser(null)} onMessage={onSelectUser} />}
    </>
  );
}
