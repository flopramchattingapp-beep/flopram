"use client";

import { useState, useEffect } from "react";
import { Community, Chat, User } from "@/lib/types";
import { communityApi, chatsApi } from "@/lib/api";
import { resolveMediaUrl } from "@/lib/media";
import { useAuth } from "@/hooks/useAuth";

interface CommunitiesPanelProps {
  users: User[];
  onSelectChat?: (chat: Chat) => void;
}

const MAX_GROUPS = 50;
const MAX_MEMBERS = 1024;

export default function CommunitiesPanel({ users, onSelectChat }: CommunitiesPanelProps) {
  const { user } = useAuth();
  const [joined, setJoined] = useState<Community[]>([]);
  const [discoverable, setDiscoverable] = useState<Community[]>([]);
  const [selectedCommunity, setSelectedCommunity] = useState<Community | null>(null);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [detail, setDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [showAddGroup, setShowAddGroup] = useState(false);
  const [myGroups, setMyGroups] = useState<Chat[]>([]);
  const [msg, setMsg] = useState("");

  const showMsg = (text: string) => { setMsg(text); setTimeout(() => setMsg(""), 3000); };

  useEffect(() => { loadCommunities(); }, []);
  const loadCommunities = async () => {
    try {
      const data = await communityApi.list();
      setJoined(data.joined);
      setDiscoverable(data.discoverable);
    } catch {}
    setLoading(false);
  };
  const loadDetail = async (id: string) => {
    setDetailLoading(true);
    try {
      const data = await communityApi.get(id);
      setDetail(data);
    } catch {}
    setDetailLoading(false);
  };
  const handleCreate = async () => {
    if (!createName.trim()) return;
    try {
      const fd = new FormData();
      fd.append("name", createName.trim());
      if (createDesc.trim()) fd.append("description", createDesc.trim());
      const community = await communityApi.create(fd);
      setJoined((prev) => [{ ...community, members: [{ id: "", communityId: community.id, userId: user!.id, role: "admin", user: user! as any, createdAt: new Date().toISOString() }], groups: [] }, ...prev]);
      setShowCreate(false); setCreateName(""); setCreateDesc(""); showMsg("Community created");
    } catch (err: any) { showMsg(err.message); }
  };
  const handleJoin = async (id: string) => {
    try {
      await communityApi.join(id);
      const c = discoverable.find((d) => d.id === id);
      if (c) {
        setJoined((prev) => [{ ...c, members: [{ id: "", communityId: id, userId: user!.id, role: "member", user: user! as any, createdAt: new Date().toISOString() }], groups: c.groups || [] }, ...prev]);
        setDiscoverable((prev) => prev.filter((d) => d.id !== id));
      }
      showMsg("Joined community");
    } catch (err: any) { showMsg(err.message); }
  };
  const handleLeave = async (id: string) => {
    try { await communityApi.leave(id); setJoined((prev) => prev.filter((c) => c.id !== id)); setSelectedCommunity(null); setDetail(null); showMsg("Left community"); } catch (err: any) { showMsg(err.message); }
  };
  const handleDelete = async (id: string) => {
    if (!confirm("Delete this community?")) return;
    try { await communityApi.delete(id); setJoined((prev) => prev.filter((c) => c.id !== id)); setSelectedCommunity(null); setDetail(null); showMsg("Community deleted"); } catch (err: any) { showMsg(err.message); }
  };
  const handleAddGroup = async (chatId: string) => {
    if (!selectedCommunity) return;
    try { await communityApi.addGroup(selectedCommunity.id, chatId); loadDetail(selectedCommunity.id); setShowAddGroup(false); showMsg("Group added"); } catch (err: any) { showMsg(err.message); }
  };
  const handleRemoveGroup = async (chatId: string) => {
    if (!selectedCommunity) return;
    try { await communityApi.removeGroup(selectedCommunity.id, chatId); loadDetail(selectedCommunity.id); showMsg("Group removed"); } catch (err: any) { showMsg(err.message); }
  };
  const openMyGroups = async () => {
    try { const data = await chatsApi.list(); setMyGroups(data.filter((c: Chat) => c.isGroup)); } catch {}
  };
  const myRole = (c: Community) => c.members?.find((m) => m.userId === user?.id)?.role || "member";
  const isMember = (id: string) => joined.some((c) => c.id === id);

  if (selectedCommunity) {
    return (
      <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <div className="px-4 py-3 border-b border-white/[0.06] flex items-center gap-3 bg-[#050508]/80 backdrop-blur-xl">
          <button onClick={() => { setSelectedCommunity(null); setDetail(null); }} className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-white/70 hover:text-white">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
          </button>
          <h2 className="text-[15px] font-semibold text-white truncate flex-1">{selectedCommunity.name}</h2>
        </div>
        {msg && <div className="mx-3 mt-3 px-3 py-2 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs text-center">{msg}</div>}
        <div className="flex-1 min-h-0 overflow-y-auto">
          {detailLoading ? (
            <div className="flex items-center justify-center h-32"><div className="w-6 h-6 border-2 border-white/20 border-t-white rounded-full animate-spin" /></div>
          ) : detail ? (
            <>
              {detail.description && <div className="m-3 p-3 rounded-2xl bg-white/[0.04] border border-white/[0.06]"><p className="text-sm text-white/70 leading-relaxed">{detail.description}</p></div>}
              <div className="mx-3 mt-3 p-3 rounded-2xl bg-white/[0.04] border border-white/[0.06]">
                <p className="text-xs text-white/40">{detail._count?.members || 0} members • {detail._count?.groups || 0}/{MAX_GROUPS} groups</p>
                <div className="flex flex-wrap gap-2 mt-2">
                  {myRole(selectedCommunity) === "admin" && (detail._count?.groups || 0) < MAX_GROUPS && <button onClick={() => { openMyGroups(); setShowAddGroup(true); }} className="px-3 py-1.5 rounded-full bg-white text-black text-xs font-medium hover:bg-white/90">+ Add Group</button>}
                  {isMember(selectedCommunity.id) && myRole(selectedCommunity) !== "admin" && <button onClick={() => handleLeave(selectedCommunity.id)} className="px-3 py-1.5 rounded-full bg-red-500 text-white text-xs font-medium">Leave</button>}
                  {myRole(selectedCommunity) === "admin" && <button onClick={() => handleDelete(selectedCommunity.id)} className="px-3 py-1.5 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 text-xs">Delete</button>}
                </div>
              </div>
              {showAddGroup && (
                <div className="m-3 p-3 rounded-2xl bg-[#141418] border border-white/10">
                  <p className="text-xs font-medium text-white mb-2">Select a group to link</p>
                  {myGroups.filter((g) => !detail.groups?.some((cg: any) => cg.chatId === g.id)).map((g) => (
                    <button key={g.id} onClick={() => handleAddGroup(g.id)} className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/[0.04] text-sm text-white/80">{g.name || "Unnamed Group"}</button>
                  ))}
                  <button onClick={() => setShowAddGroup(false)} className="text-xs text-white/40 mt-2 hover:text-white">Cancel</button>
                </div>
              )}
              {detail.announcementChat && (
                <div className="m-3 p-3 rounded-2xl bg-amber-500/[0.06] border border-amber-500/10">
                  <p className="text-[11px] tracking-[0.12em] uppercase font-semibold text-white/30 mb-2">Announcement</p>
                  <button onClick={() => onSelectChat?.(detail.announcementChat)} className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-white/[0.04] text-left">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-white flex-shrink-0">📢</div>
                    <div><p className="text-sm font-medium text-white">{detail.announcementChat.name}</p><p className="text-xs text-white/40">Admin-only</p></div>
                  </button>
                </div>
              )}
              {detail.groups?.length > 0 && (
                <div className="m-3">
                  <p className="text-[11px] tracking-[0.12em] uppercase font-semibold text-white/30 px-1 mb-2">Groups • {detail._count?.groups || 0}/{MAX_GROUPS}</p>
                  <div className="space-y-1">
                    {detail.groups.map((cg: any) => (
                      <div key={cg.id} className="flex items-center gap-2 p-2 rounded-2xl hover:bg-white/[0.04] border border-transparent hover:border-white/[0.06] group">
                        <button onClick={() => onSelectChat?.(cg.chat)} className="flex-1 flex items-center gap-3 text-left">
                          <div className="w-10 h-10 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-sm font-bold text-white flex-shrink-0">{cg.chat.avatar ? <img src={resolveMediaUrl(cg.chat.avatar)} alt="" className="w-full h-full object-cover rounded-full" /> : (cg.chat.name?.charAt(0) || "G").toUpperCase()}</div>
                          <div><p className="text-sm font-medium text-white truncate">{cg.chat.name || "Unnamed"}</p><p className="text-xs text-white/40">{cg.chat._count?.members || 0}/{MAX_MEMBERS}</p></div>
                        </button>
                        {myRole(selectedCommunity) === "admin" && <button onClick={() => handleRemoveGroup(cg.chatId)} className="opacity-0 group-hover:opacity-100 w-7 h-7 rounded-full bg-white/5 flex items-center justify-center text-white/40 hover:text-red-400">✕</button>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="m-3">
                <p className="text-[11px] tracking-[0.12em] uppercase font-semibold text-white/30 px-1 mb-2">Members • {detail._count?.members || 0}</p>
                <div className="space-y-1">
                  {detail.members?.map((m: any) => (
                    <div key={m.id} className="flex items-center gap-3 p-2 rounded-xl hover:bg-white/[0.03] group">
                      <div className="relative"><div className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-xs font-bold text-white overflow-hidden">{m.user.avatar ? <img src={resolveMediaUrl(m.user.avatar)} alt="" className="w-full h-full object-cover" /> : m.user.username.charAt(0).toUpperCase()}</div>{m.user.online && <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-[#050508]" />}</div>
                      <div className="flex-1 min-w-0"><p className="text-sm text-white truncate">{m.user.username}{m.userId === user?.id && <span className="text-white/30"> • you</span>}</p></div>
                      {m.role === "admin" && <span className="px-2 py-0.5 rounded-full bg-white text-black text-[10px] font-medium">Admin</span>}
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <button onClick={() => loadDetail(selectedCommunity.id)} className="w-full p-8 text-center text-sm text-white/40 hover:text-white">Tap to load details</button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
      <div className="px-4 pt-4 pb-3 border-b border-white/[0.06] bg-[#050508]/80 backdrop-blur-xl">
        <div className="flex items-center justify-between">
          <div><h2 className="text-[18px] font-semibold tracking-tight text-white">Communities</h2><p className="text-xs text-white/40 mt-0.5">{joined.length} joined • {discoverable.length} discover</p></div>
          <button onClick={() => setShowCreate(!showCreate)} className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors ${showCreate ? "bg-white text-black border-white" : "bg-white/[0.06] border-white/[0.08] text-white/70 hover:text-white"}`}>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
          </button>
        </div>
      </div>
      {msg && <div className="mx-3 mt-3 px-3 py-2 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs text-center">{msg}</div>}
      {showCreate && (
        <div className="mx-3 mt-3 p-3 rounded-2xl bg-white/[0.04] border border-white/10 backdrop-blur-xl space-y-2">
          <input type="text" placeholder="Community name" value={createName} onChange={(e) => setCreateName(e.target.value)} autoFocus className="w-full px-4 py-2.5 rounded-full bg-white/[0.06] border border-white/[0.08] text-white text-sm placeholder:text-white/30 focus:outline-none focus:border-white/15" />
          <input type="text" placeholder="Description (optional)" value={createDesc} onChange={(e) => setCreateDesc(e.target.value)} className="w-full px-4 py-2.5 rounded-full bg-white/[0.06] border border-white/[0.08] text-white text-sm placeholder:text-white/30 focus:outline-none focus:border-white/15" />
          <div className="flex gap-2"><button onClick={handleCreate} disabled={!createName.trim()} className="flex-1 py-2.5 rounded-full bg-white text-black text-sm font-medium disabled:opacity-40 hover:bg-white/90">Create</button><button onClick={() => { setShowCreate(false); setCreateName(""); setCreateDesc(""); }} className="px-4 py-2.5 rounded-full bg-white/[0.06] border border-white/10 text-white text-sm">Cancel</button></div>
        </div>
      )}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {loading ? (
          <div className="p-3 space-y-3 animate-pulse"><div className="h-16 bg-white/[0.04] rounded-2xl" /><div className="h-16 bg-white/[0.04] rounded-2xl" /></div>
        ) : (
          <>
            {joined.length > 0 && (
              <>
                <div className="px-4 pt-4 pb-2 flex items-center gap-2"><span className="w-1 h-1 rounded-full bg-emerald-500" /><span className="text-[11px] tracking-[0.14em] uppercase font-semibold text-white/30">Your communities</span></div>
                <div className="px-3 space-y-1">
                  {joined.map((c) => (
                    <button key={c.id} onClick={() => { setSelectedCommunity(c); loadDetail(c.id); }} className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-white/[0.04] border border-transparent hover:border-white/[0.06] text-left transition-colors group">
                      <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center text-sm font-bold text-white flex-shrink-0 shadow-sm">{c.avatar ? <img src={resolveMediaUrl(c.avatar)} alt="" className="w-full h-full object-cover rounded-2xl" /> : c.name.charAt(0).toUpperCase()}</div>
                      <div className="flex-1 min-w-0"><p className="text-sm font-medium text-white truncate group-hover:text-white">{c.name}</p><p className="text-xs text-white/40">{c._count?.members || 0} members • {c._count?.groups || 0} groups</p></div>
                      {myRole(c) === "admin" && <span className="px-2 py-1 rounded-full bg-white text-black text-[10px] font-medium">Admin</span>}
                    </button>
                  ))}
                </div>
              </>
            )}
            {discoverable.length > 0 && (
              <>
                <div className="px-4 pt-4 pb-2 flex items-center gap-2"><span className="w-1 h-1 rounded-full bg-white/20" /><span className="text-[11px] tracking-[0.14em] uppercase font-semibold text-white/30">Discover</span></div>
                <div className="px-3 space-y-1">
                  {discoverable.map((c) => (
                    <div key={c.id} className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.06]">
                      <div className="w-11 h-11 rounded-2xl bg-white/[0.06] border border-white/10 flex items-center justify-center text-sm font-bold text-white flex-shrink-0">{c.avatar ? <img src={resolveMediaUrl(c.avatar)} alt="" className="w-full h-full object-cover rounded-2xl" /> : c.name.charAt(0).toUpperCase()}</div>
                      <div className="flex-1 min-w-0"><p className="text-sm font-medium text-white truncate">{c.name}</p><p className="text-xs text-white/40">{c._count?.members || 0} members</p></div>
                      <button onClick={() => handleJoin(c.id)} className="px-3.5 py-1.5 rounded-full bg-white text-black text-xs font-medium hover:bg-white/90">Join</button>
                    </div>
                  ))}
                </div>
              </>
            )}
            {joined.length === 0 && discoverable.length === 0 && (
              <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
                <div className="w-16 h-16 rounded-full bg-white/[0.04] border border-white/[0.06] flex items-center justify-center mb-3">
                  <svg className="w-7 h-7 text-white/20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.2} d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" strokeWidth={1.2} /></svg>
                </div>
                <p className="text-white text-sm font-medium">No communities yet</p><p className="text-white/40 text-xs mt-1">Create or join one to get started</p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
