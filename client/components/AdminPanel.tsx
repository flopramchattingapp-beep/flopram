"use client";

import { useState, useEffect, useCallback } from "react";
import { LayoutDashboard, Users, MessageSquare, MessagesSquare, ClipboardList, BriefcaseBusiness, ShoppingBag, Activity } from "lucide-react";
import { PanelSkeleton, StatSkeleton } from "./ui/Skeleton";
import { adminApi } from "@/lib/api";

type AdminTab = "stats" | "users" | "messages" | "chats" | "activity" | "businesses" | "commerce" | "health" | "feedback";

export default function AdminPanel() {
  const [tab, setTab] = useState<AdminTab>("stats");
  const [stats, setStats] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [chats, setChats] = useState<any[]>([]);
  const [activity, setActivity] = useState<any[]>([]);
  const [businesses, setBusinesses] = useState<any[]>([]);
  const [commerce, setCommerce] = useState<any>(null);
  const [health, setHealth] = useState<any>(null);
  const [feedback, setFeedback] = useState<any[]>([]);
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [selectedChat, setSelectedChat] = useState<any>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");

  const showMsg = (text: string) => { setMsg(text); setTimeout(() => setMsg(""), 3000); };

  const loadStats = useCallback(async () => {
    try { setStats(await adminApi.stats()); } catch {}
  }, []);

  const loadUsers = useCallback(async (q?: string) => {
    setLoading(true);
    try { setUsers(await adminApi.users(q)); } catch {}
    setLoading(false);
  }, []);

  const loadMessages = useCallback(async (q?: string, chatId?: string) => {
    setLoading(true);
    try { setMessages(await adminApi.messages(q, chatId)); } catch {}
    setLoading(false);
  }, []);

  const loadChats = useCallback(async () => {
    setLoading(true);
    try { setChats(await adminApi.chats()); } catch {}
    setLoading(false);
  }, []);

  const loadActivity = useCallback(async () => {
    setLoading(true);
    try { setActivity(await adminApi.activity()); } catch {}
    setLoading(false);
  }, []);

  const loadBusinesses = useCallback(async (q?: string) => {
    setLoading(true);
    try { setBusinesses(await adminApi.businesses(q)); } catch (err: any) { showMsg(err.message || "Could not load businesses"); }
    setLoading(false);
  }, []);

  const loadCommerce = useCallback(async () => {
    setLoading(true);
    try { setCommerce(await adminApi.commerce()); } catch (err: any) { showMsg(err.message || "Could not load commerce"); }
    setLoading(false);
  }, []);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    try { setHealth(await adminApi.healthSummary()); } catch (err: any) { showMsg(err.message || "Could not load platform health"); }
    setLoading(false);
  }, []);

  const loadFeedback = useCallback(async () => {
    setLoading(true);
    try { setFeedback(await adminApi.feedback()); } catch (err: any) { showMsg(err.message || "Could not load support inbox"); }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (tab === "stats") loadStats();
    else if (tab === "users") loadUsers();
    else if (tab === "messages") loadMessages();
    else if (tab === "chats") loadChats();
    else if (tab === "activity") loadActivity();
    else if (tab === "businesses") loadBusinesses();
    else if (tab === "commerce") loadCommerce();
    else if (tab === "health") loadHealth();
    else if (tab === "feedback") loadFeedback();
  }, [tab]);

  const handleSearch = async () => {
    if (tab === "users") loadUsers(searchQuery || undefined);
    else if (tab === "messages") loadMessages(searchQuery || undefined);
    else if (tab === "businesses") loadBusinesses(searchQuery || undefined);
  };

  const handleBan = async (userId: string, currentBanned: boolean) => {
    try {
      await adminApi.banUser(userId, !currentBanned);
      showMsg(currentBanned ? "User unbanned" : "User banned");
      loadUsers(searchQuery || undefined);
      if (selectedUser?.id === userId) setSelectedUser({ ...selectedUser, isBanned: !currentBanned });
    } catch (err: any) { showMsg(err.message); }
  };

  const handleVerify = async (userId: string, current: boolean) => {
    try {
      await adminApi.verifyUser(userId, !current);
      showMsg(current ? "Verification removed" : "User verified");
      loadUsers(searchQuery || undefined);
      if (selectedUser?.id === userId) setSelectedUser({ ...selectedUser, isVerified: !current });
    } catch (err: any) { showMsg(err.message); }
  };

  const handleSetAdmin = async (userId: string, current: boolean) => {
    try {
      await adminApi.setAdmin(userId, !current);
      showMsg(current ? "Admin removed" : "Admin granted");
      loadUsers(searchQuery || undefined);
    } catch (err: any) { showMsg(err.message); }
  };

  const handleDelete = async (userId: string) => {
    if (!confirm("Are you sure you want to delete this user?")) return;
    try {
      await adminApi.deleteUser(userId);
      showMsg("User deleted");
      setSelectedUser(null);
      loadUsers(searchQuery || undefined);
    } catch (err: any) { showMsg(err.message); }
  };

  const handleViewUser = async (userId: string) => {
    try {
      const data = await adminApi.getUser(userId);
      setSelectedUser(data);
    } catch (err: any) { showMsg(err.message); }
  };

  const handleViewChat = async (chatId: string) => {
    try {
      const msgs = await adminApi.chatMessages(chatId);
      const chat = chats.find((c) => c.id === chatId);
      setSelectedChat({ ...chat, messages: msgs });
    } catch (err: any) { showMsg(err.message); }
  };

  const formatDate = (d: string) => new Date(d).toLocaleString();

  const TABS: { key: AdminTab; label: string; Icon: typeof LayoutDashboard }[] = [
    { key: "stats", label: "Dashboard", Icon: LayoutDashboard },
    { key: "users", label: "Users", Icon: Users },
    { key: "messages", label: "Messages", Icon: MessageSquare },
    { key: "chats", label: "Chats", Icon: MessagesSquare },
    { key: "activity", label: "Activity", Icon: ClipboardList },
    { key: "businesses", label: "Businesses", Icon: BriefcaseBusiness },
    { key: "commerce", label: "Commerce", Icon: ShoppingBag },
    { key: "health", label: "Health", Icon: Activity },
    { key: "feedback", label: "Support", Icon: MessageSquare },
  ];

  return (
    <div className="h-full flex flex-col bg-gray-950 text-white">
      <div className="px-4 py-3 border-b border-gray-800 flex items-center gap-3 flex-shrink-0">
        <svg className="w-6 h-6 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
        </svg>
        <h2 className="text-lg font-bold">Admin Control Panel</h2>
        {msg && <span className="ml-auto text-green-400 text-xs bg-green-600/10 px-3 py-1 rounded-full">{msg}</span>}
      </div>

      <div className="flex border-b border-gray-800 flex-shrink-0">
        {TABS.map((t) => (
          <button key={t.key} onClick={() => { setTab(t.key); setSearchQuery(""); setSelectedUser(null); setSelectedChat(null); }}
            className={`flex-1 py-2.5 text-xs font-medium transition-colors ${tab === t.key ? "text-green-500 border-b-2 border-green-500" : "text-gray-400 hover:text-gray-300"}`}>
            <span className="inline-flex items-center gap-1.5 justify-center"><t.Icon className="w-3.5 h-3.5" />{t.label}</span>
          </button>
        ))}
      </div>

      {(tab === "users" || tab === "messages" || tab === "businesses") && (
        <div className="px-4 py-2 border-b border-gray-800 flex gap-2 flex-shrink-0">
          <input type="text" placeholder={`Search ${tab}...`} value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            className="flex-1 px-3 py-1.5 bg-gray-800 text-white rounded-lg border border-gray-700 text-sm focus:outline-none focus:border-green-500" />
          <button onClick={handleSearch} className="px-3 py-1.5 bg-green-600 text-white rounded-lg text-sm hover:bg-green-500">Search</button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        {tab === "stats" && stats && (
          <div className="p-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: "Total Users", value: stats.users, color: "text-blue-400" },
                { label: "Online Now", value: stats.onlineNow, color: "text-emerald-400" },
                { label: "Total Messages", value: stats.messages, color: "text-purple-400" },
                { label: "Messages (24h)", value: stats.messagesLast24h, color: "text-yellow-400" },
                { label: "Total Chats", value: stats.chats, color: "text-cyan-400" },
                { label: "Groups", value: stats.groups, color: "text-pink-400" },
                { label: "Active Statuses", value: stats.activeStatuses, color: "text-orange-400" },
                { label: "Verified Users", value: stats.verified, color: "text-green-300" },
                { label: "Banned Users", value: stats.banned, color: "text-red-400" },
              ].map((s) => (
                <div key={s.label} className="bg-gray-800/50 rounded-xl p-4">
                  <p className="text-gray-400 text-xs uppercase tracking-wide">{s.label}</p>
                  <p className={`${s.color} text-2xl font-bold mt-1`}>{s.value?.toLocaleString() || 0}</p>
                </div>
              ))}
            </div>
            <button onClick={loadStats} className="w-full py-2 bg-gray-800 text-gray-400 rounded-lg text-xs hover:bg-gray-700 transition-colors">
              Refresh
            </button>
          </div>
        )}

        {tab === "users" && !selectedUser && (
          <div>
            {loading ? (
              <div className="p-4"><PanelSkeleton /></div>
            ) : users.length === 0 ? (
              <p className="text-gray-500 text-xs text-center mt-8">No users found</p>
            ) : (
              users.map((u) => (
                <div key={u.id} className="px-4 py-3 border-b border-gray-800/50 hover:bg-gray-800/30 transition-colors">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-green-600 flex items-center justify-center text-sm font-bold text-white overflow-hidden flex-shrink-0">
                      {u.avatar ? <img src={u.avatar} alt="" className="w-full h-full object-cover" /> : u.username.charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-white text-sm font-medium truncate">{u.username}</span>
                        {u.isAdmin && <span className="text-[10px] bg-yellow-600/20 text-yellow-400 px-1.5 py-0.5 rounded">ADMIN</span>}
                        {u.isVerified && <span className="text-[10px] bg-blue-600/20 text-blue-400 px-1.5 py-0.5 rounded">VERIFIED</span>}
                        {u.isBanned && <span className="text-[10px] bg-red-600/20 text-red-400 px-1.5 py-0.5 rounded">BANNED</span>}
                      </div>
                      <p className="text-gray-500 text-xs truncate">{u.email}</p>
                    </div>
                    <button onClick={() => handleViewUser(u.id)} className="text-gray-400 hover:text-white text-xs px-2 py-1 rounded hover:bg-gray-800">
                      View
                    </button>
                  </div>
                  <div className="flex gap-3 mt-2 ml-13">
                    <button onClick={() => handleBan(u.id, u.isBanned)} className={`text-xs ${u.isBanned ? "text-green-400 hover:text-green-300" : "text-red-400 hover:text-red-300"}`}>
                      {u.isBanned ? "Unban" : "Ban"}
                    </button>
                    <button onClick={() => handleVerify(u.id, u.isVerified)} className={`text-xs ${u.isVerified ? "text-gray-500 hover:text-gray-400" : "text-blue-400 hover:text-blue-300"}`}>
                      {u.isVerified ? "Unverify" : "Verify"}
                    </button>
                    <button onClick={() => handleSetAdmin(u.id, u.isAdmin)} className={`text-xs ${u.isAdmin ? "text-gray-500 hover:text-gray-400" : "text-yellow-400 hover:text-yellow-300"}`}>
                      {u.isAdmin ? "Demote" : "Make Admin"}
                    </button>
                    <span className="text-gray-600 text-xs">{u._count?.messages || 0} msgs</span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === "users" && selectedUser && (
          <div className="p-4">
            <button onClick={() => setSelectedUser(null)} className="text-green-400 text-xs mb-3 hover:underline">&larr; Back to users</button>
            <div className="bg-gray-800/50 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-full bg-green-600 flex items-center justify-center text-xl font-bold text-white overflow-hidden">
                  {selectedUser.avatar ? <img src={selectedUser.avatar} alt="" className="w-full h-full object-cover" /> : selectedUser.username.charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-white font-bold">{selectedUser.username}</span>
                    {selectedUser.isAdmin && <span className="text-[10px] bg-yellow-600/20 text-yellow-400 px-1.5 py-0.5 rounded">ADMIN</span>}
                    {selectedUser.isVerified && <span className="text-[10px] bg-blue-600/20 text-blue-400 px-1.5 py-0.5 rounded">VERIFIED</span>}
                    {selectedUser.isBanned && <span className="text-[10px] bg-red-600/20 text-red-400 px-1.5 py-0.5 rounded">BANNED</span>}
                  </div>
                  <p className="text-gray-400 text-xs">{selectedUser.email}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-gray-900 rounded-lg p-2"><span className="text-gray-500">Phone</span><p className="text-white">{selectedUser.phone || "N/A"}</p></div>
                <div className="bg-gray-900 rounded-lg p-2"><span className="text-gray-500">Online</span><p className={selectedUser.online ? "text-emerald-400" : "text-gray-400"}>{selectedUser.online ? "Yes" : "No"}</p></div>
                <div className="bg-gray-900 rounded-lg p-2"><span className="text-gray-500">Messages</span><p className="text-white">{selectedUser._count?.messages}</p></div>
                <div className="bg-gray-900 rounded-lg p-2"><span className="text-gray-500">Groups</span><p className="text-white">{selectedUser._count?.chatMembers}</p></div>
                <div className="bg-gray-900 rounded-lg p-2"><span className="text-gray-500">Statuses</span><p className="text-white">{selectedUser._count?.statuses}</p></div>
                <div className="bg-gray-900 rounded-lg p-2"><span className="text-gray-500">Payments</span><p className="text-white">{(selectedUser._count?.sentPayments || 0) + (selectedUser._count?.receivedPayments || 0)}</p></div>
                <div className="bg-gray-900 rounded-lg p-2"><span className="text-gray-500">Joined</span><p className="text-white">{formatDate(selectedUser.createdAt)}</p></div>
                <div className="bg-gray-900 rounded-lg p-2"><span className="text-gray-500">Privacy</span><p className="text-white">{selectedUser.lastSeenVisibility}</p></div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => handleBan(selectedUser.id, selectedUser.isBanned)} className={`py-2 rounded-lg text-xs font-medium ${selectedUser.isBanned ? "bg-green-600 text-white" : "bg-red-600/20 text-red-400 border border-red-600/30"}`}>
                  {selectedUser.isBanned ? "Unban" : "Ban"}
                </button>
                <button onClick={() => handleVerify(selectedUser.id, selectedUser.isVerified)} className={`py-2 rounded-lg text-xs font-medium ${selectedUser.isVerified ? "bg-gray-700 text-gray-300" : "bg-blue-600/20 text-blue-400 border border-blue-600/30"}`}>
                  {selectedUser.isVerified ? "Unverify" : "Verify"}
                </button>
                <button onClick={() => handleSetAdmin(selectedUser.id, selectedUser.isAdmin)} className={`py-2 rounded-lg text-xs font-medium ${selectedUser.isAdmin ? "bg-gray-700 text-gray-300" : "bg-yellow-600/20 text-yellow-400 border border-yellow-600/30"}`}>
                  {selectedUser.isAdmin ? "Demote" : "Make Admin"}
                </button>
                <button onClick={() => handleDelete(selectedUser.id)} className="py-2 rounded-lg text-xs font-medium bg-red-600 text-white hover:bg-red-500">
                  Delete
                </button>
              </div>

              <div className="rounded-lg border border-gray-700 bg-gray-900/70 p-3 text-xs text-gray-400">
                <p className="font-medium text-gray-300 mb-1">Quick notes</p>
                <p>Use verification for trusted accounts, bans for abuse, and admin access only for moderation staff.</p>
              </div>

              {selectedUser.recentMessages?.length > 0 && (
                <div>
                  <p className="text-gray-400 text-xs font-medium uppercase tracking-wide mb-2">Recent Messages</p>
                  <div className="space-y-1 max-h-60 overflow-y-auto">
                    {selectedUser.recentMessages.map((m: any) => (
                      <div key={m.id} className="bg-gray-900 rounded-lg p-2 text-xs">
                        <p className="text-white truncate">{m.text || `[${m.type}]`}</p>
                        <p className="text-gray-600 text-[10px]">{formatDate(m.createdAt)}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedUser.chats?.length > 0 && (
                <div>
                  <p className="text-gray-400 text-xs font-medium uppercase tracking-wide mb-2">Member of</p>
                  <div className="space-y-1 max-h-40 overflow-y-auto">
                    {selectedUser.chats.map((c: any) => (
                      <div key={c.id} className="bg-gray-900 rounded-lg p-2 text-xs flex items-center gap-2">
                        <span className={c.isGroup ? "text-green-400" : "text-blue-400"}>{c.isGroup ? <Users className="w-3.5 h-3.5" /> : <MessageSquare className="w-3.5 h-3.5" />}</span>
                        <span className="text-white">{c.name || "Direct chat"}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "messages" && !selectedChat && (
          <div>
            {loading ? (
              <div className="p-4"><PanelSkeleton /></div>
            ) : messages.length === 0 ? (
              <p className="text-gray-500 text-xs text-center mt-8">No messages found</p>
            ) : (
              messages.map((m) => (
                <div key={m.id} className="px-4 py-3 border-b border-gray-800/50 hover:bg-gray-800/30 transition-colors">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-green-400 text-xs font-medium">{m.sender?.username}</span>
                    <span className="text-gray-600 text-[10px]">in</span>
                    <span className="text-gray-400 text-xs">{m.chat?.name || "Direct"}</span>
                    <span className="text-gray-600 text-[10px] ml-auto">{formatDate(m.createdAt)}</span>
                  </div>
                  <p className="text-gray-300 text-xs truncate">{m.text || `[${m.type}]`}</p>
                </div>
              ))
            )}
          </div>
        )}

        {tab === "messages" && selectedChat && (
          <div className="p-4">
            <button onClick={() => setSelectedChat(null)} className="text-green-400 text-xs mb-3 hover:underline">&larr; Back to messages</button>
            <h3 className="text-white text-sm font-medium mb-3">{selectedChat.name || "Direct chat"} — {selectedChat.messages?.length || 0} messages</h3>
            <div className="space-y-2 max-h-[60vh] overflow-y-auto">
              {selectedChat.messages?.map((m: any) => (
                <div key={m.id} className="bg-gray-800/50 rounded-lg p-2">
                  <div className="flex items-center gap-2">
                    <span className="text-green-400 text-xs font-medium">{m.sender?.username}</span>
                    <span className="text-gray-600 text-[10px]">{formatDate(m.createdAt)}</span>
                  </div>
                  <p className="text-gray-300 text-xs mt-1">{m.text || `[${m.type}]`}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "chats" && (
          <div>
            {loading ? (
              <div className="p-4"><PanelSkeleton /></div>
            ) : chats.length === 0 ? (
              <p className="text-gray-500 text-xs text-center mt-8">No chats found</p>
            ) : (
              chats.map((c) => (
                <button key={c.id} onClick={() => handleViewChat(c.id)}
                  className="w-full px-4 py-3 border-b border-gray-800/50 hover:bg-gray-800/30 transition-colors text-left">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-green-600 flex items-center justify-center text-xs font-bold text-white flex-shrink-0">
                      {c.name?.charAt(0).toUpperCase() || "C"}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-white text-sm font-medium truncate">{c.name || "Direct chat"}</span>
                        {c.isGroup && <span className="text-[10px] bg-green-600/20 text-green-400 px-1.5 py-0.5 rounded">GROUP</span>}
                      </div>
                      <p className="text-gray-500 text-xs">{c.memberCount} members · {c.messageCount} messages</p>
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        )}

        {tab === "businesses" && (
          <div>
            {loading ? <div className="p-4"><PanelSkeleton /></div> : businesses.length === 0 ? (
              <p className="text-gray-500 text-xs text-center mt-8">No business portfolios found</p>
            ) : businesses.map((b) => (
              <div key={b.id} className="px-4 py-3 border-b border-gray-800/50">
                <div className="flex items-center gap-2">
                  <BriefcaseBusiness className="w-4 h-4 text-green-400" />
                  <span className="text-white text-sm font-semibold">{b.businessName}</span>
                  {b.verified && <span className="text-[10px] text-green-400 bg-green-500/10 px-2 py-0.5 rounded">VERIFIED</span>}
                  {b.user?.isBanned && <span className="text-[10px] text-red-400 bg-red-500/10 px-2 py-0.5 rounded">OWNER BANNED</span>}
                </div>
                <p className="text-gray-400 text-xs mt-1">{b.category || "Uncategorized"} · @{b.user?.username} · {b.user?.email}</p>
                <p className="text-gray-500 text-[11px] mt-1">{b.user?._count?.catalogItems || 0} catalog items · {b.user?._count?.ownedOrders || 0} orders · {b.user?._count?.bookingsOwned || 0} bookings</p>
                <p className="text-gray-600 text-[10px] mt-1">Created {formatDate(b.createdAt)} · Owner ID {b.userId}</p>
              </div>
            ))}
          </div>
        )}

        {tab === "commerce" && (
          <div className="p-4 space-y-4">
            {loading ? <PanelSkeleton /> : commerce ? (
              <>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {Object.entries(commerce.totals || {}).map(([key, value]: [string, any]) => (
                    <div key={key} className="bg-gray-800/50 rounded-xl p-3">
                      <p className="text-gray-500 text-[10px] uppercase">{key}</p>
                      <p className="text-white text-xl font-bold">{Number(value).toLocaleString()}</p>
                    </div>
                  ))}
                </div>
                <h3 className="text-white text-sm font-semibold">Recent orders</h3>
                {(commerce.recentOrders || []).slice(0, 20).map((o: any) => (
                  <div key={o.id} className="bg-gray-800/40 rounded-lg p-3">
                    <div className="flex justify-between gap-2"><span className="text-white text-xs font-medium">{o.orderNumber}</span><span className="text-green-400 text-xs">{o.status}</span></div>
                    <p className="text-gray-400 text-[11px] mt-1">{o.customer?.username} → {o.businessOwner?.businessProfile?.businessName || o.businessOwner?.username}</p>
                    <p className="text-gray-500 text-[10px]">{o.currency} {(o.totalCents / 100).toFixed(2)} · {formatDate(o.createdAt)}</p>
                  </div>
                ))}
                <h3 className="text-white text-sm font-semibold">Recent bookings</h3>
                {(commerce.recentBookings || []).slice(0, 20).map((b: any) => (
                  <div key={b.id} className="bg-gray-800/40 rounded-lg p-3">
                    <div className="flex justify-between gap-2"><span className="text-white text-xs font-medium">{b.bookingNumber}</span><span className="text-cyan-400 text-xs">{b.status}</span></div>
                    <p className="text-gray-400 text-[11px] mt-1">{b.customer?.username} → {b.businessOwner?.businessProfile?.businessName || b.businessOwner?.username}</p>
                    <p className="text-gray-500 text-[10px]">{formatDate(b.startAt)} · {b.timezone}</p>
                  </div>
                ))}
                <h3 className="text-white text-sm font-semibold">Recent payment attempts</h3>
                {(commerce.recentPayments || []).slice(0, 20).map((p: any) => (
                  <div key={p.id} className="bg-gray-800/40 rounded-lg p-3">
                    <div className="flex justify-between gap-2"><span className="text-white text-xs">{p.provider}</span><span className="text-yellow-300 text-xs">{p.status}</span></div>
                    <p className="text-gray-400 text-[11px]">{p.customer?.username} · {p.currency} {(p.amountCents / 100).toFixed(2)}</p>
                  </div>
                ))}
              </>
            ) : <p className="text-gray-500 text-xs">No commerce data available.</p>}
          </div>
        )}

        {tab === "feedback" && (
          <div>
            {loading ? <div className="p-4"><PanelSkeleton /></div> : feedback.length === 0 ? (
              <p className="mt-8 text-center text-xs text-gray-500">No support messages yet</p>
            ) : feedback.map((item) => (
              <div key={item.id} className="border-b border-gray-800/60 px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className={`rounded px-2 py-0.5 text-[10px] uppercase ${item.tier === "business" ? "bg-amber-500/15 text-amber-300" : item.tier === "premium" ? "bg-cyan-500/15 text-cyan-300" : "bg-gray-700 text-gray-300"}`}>{item.tier || "free"}</span>
                  <span className="text-xs text-gray-300">@{item.user?.username || "unknown"}</span>
                  <span className="ml-auto text-[10px] text-gray-600">{formatDate(item.createdAt)}</span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm text-gray-200">{item.message}</p>
                <p className="mt-1 text-[10px] text-gray-600">{item.user?.email}</p>
              </div>
            ))}
          </div>
        )}

        {tab === "health" && (
          <div className="p-4 space-y-3">
            {loading ? <PanelSkeleton /> : health ? (
              <>
                <p className="text-gray-400 text-xs">Operational activity over the last {health.window}</p>
                <div className="grid grid-cols-2 gap-3">
                  {Object.entries(health).filter(([k]) => k !== "window").map(([key, value]: [string, any]) => (
                    <div key={key} className="bg-gray-800/50 rounded-xl p-4">
                      <p className="text-gray-500 text-[10px] uppercase">{key.replace(/([A-Z])/g, " $1")}</p>
                      <p className="text-white text-2xl font-bold mt-1">{Number(value).toLocaleString()}</p>
                    </div>
                  ))}
                </div>
                <p className="text-gray-500 text-[11px]">This is an activity and exception summary, not a live infrastructure uptime monitor.</p>
              </>
            ) : <p className="text-gray-500 text-xs">No health summary available.</p>}
          </div>
        )}

        {tab === "activity" && (
          <div>
            {loading ? (
              <div className="p-4"><PanelSkeleton /></div>
            ) : activity.length === 0 ? (
              <p className="text-gray-500 text-xs text-center mt-8">No activity logged</p>
            ) : (
              activity.map((log) => (
                <div key={log.id} className="px-4 py-3 border-b border-gray-800/50">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-xs px-2 py-0.5 rounded ${
                      log.action.includes("BAN") ? "bg-red-600/20 text-red-400" :
                      log.action.includes("DELETE") ? "bg-red-600/20 text-red-400" :
                      log.action.includes("VERIFY") ? "bg-blue-600/20 text-blue-400" :
                      log.action.includes("ADMIN") ? "bg-yellow-600/20 text-yellow-400" :
                      "bg-gray-600/20 text-gray-400"
                    }`}>{log.action}</span>
                    <span className="text-gray-500 text-xs">by {log.admin?.username || "system"}</span>
                    <span className="text-gray-600 text-[10px] ml-auto">{formatDate(log.createdAt)}</span>
                  </div>
                  {log.details && <p className="text-gray-500 text-xs mt-1">{log.details}</p>}
                  {log.targetId && <p className="text-[10px] text-gray-600 mt-1">Target: {log.targetId}</p>}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
