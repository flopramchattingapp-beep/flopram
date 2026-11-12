"use client";

import { useState, useEffect, useRef } from "react";
import { Channel, User } from "@/lib/types";
import { channelApi, requestErrorMessage } from "@/lib/api";
import { resolveMediaUrl } from "@/lib/media";

interface ChannelsPanelProps {
  users: User[];
  onSelectChannel?: (channel: Channel) => void;
}

export default function ChannelsPanel({ users, onSelectChannel }: ChannelsPanelProps) {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [myChannels, setMyChannels] = useState<Channel[]>([]);
  const [personalChannel, setPersonalChannel] = useState<Channel | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [msg, setMsg] = useState("");
  const [loadError, setLoadError] = useState("");
  const requestId = useRef(0);

  const showMsg = (text: string) => { setMsg(text); setTimeout(() => setMsg(""), 3000); };

  const loadData = async (q?: string) => {
    const currentRequest = ++requestId.current;
    setLoading(true);
    setLoadError("");
    const [directory, mine, personal] = await Promise.allSettled([
      channelApi.list(q || undefined),
      channelApi.my(),
      channelApi.myPersonal(),
    ]);
    if (currentRequest !== requestId.current) return;

    const errors: unknown[] = [];
    if (directory.status === "fulfilled") setChannels(directory.value.channels || []);
    else errors.push(directory.reason);
    if (mine.status === "fulfilled") setMyChannels(mine.value);
    else errors.push(mine.reason);
    if (personal.status === "fulfilled") setPersonalChannel(personal.value);
    else errors.push(personal.reason);

    if (errors.length) {
      setLoadError(requestErrorMessage(errors[0], "Could not load channels."));
    }
    setLoading(false);
  };

  useEffect(() => {
    void loadData();
    return () => { requestId.current += 1; };
    // Load once when the panel opens. Search changes are handled separately.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const handleCreate = async () => {
    if (!createName.trim()) return;
    try {
      const fd = new FormData();
      fd.append("name", createName.trim());
      if (createDesc.trim()) fd.append("description", createDesc.trim());
      const channel = await channelApi.create(fd);
      setMyChannels((prev) => [channel, ...prev]);
      setShowCreate(false); setCreateName(""); setCreateDesc(""); showMsg("Channel created");
    } catch (err: any) { showMsg(err.message); }
  };
  const handleFollow = async (id: string) => {
    try {
      await channelApi.follow(id);
      setChannels((prev) => prev.map((c) => c.id === id ? { ...c, isFollowing: true, _count: c._count ? { ...c._count, followers: (c._count.followers || 0) + 1 } : undefined } : c));
      showMsg("Following");
    } catch (err: any) { showMsg(err.message); }
  };
  const handleUnfollow = async (id: string) => {
    try {
      await channelApi.unfollow(id);
      setChannels((prev) => prev.map((c) => c.id === id ? { ...c, isFollowing: false, _count: c._count ? { ...c._count, followers: Math.max(0, (c._count.followers || 1) - 1) } : undefined } : c));
      setMyChannels((prev) => prev.filter((c) => c.id !== id));
      showMsg("Unfollowed");
    } catch (err: any) { showMsg(err.message); }
  };
  const handleSearch = (q: string) => { setSearch(q); void loadData(q); };

  return (
    <div className="w-full h-full min-h-0 bg-[#050508] border-r border-white/[0.06] flex flex-col">
      <div className="px-4 pt-4 pb-3 border-b border-white/[0.06] bg-[#050508]/80 backdrop-blur-xl">
        <div className="flex items-center justify-between">
          <div><h2 className="text-[18px] font-semibold tracking-tight text-white">Channels</h2><p className="text-xs text-white/40 mt-0.5">{myChannels.length} following • {channels.length} discover</p></div>
          <button onClick={() => setShowCreate(!showCreate)} className={`w-8 h-8 rounded-full border flex items-center justify-center transition-all active:scale-[0.96] ${showCreate ? "bg-white text-black border-white" : "bg-white/[0.06] border-white/[0.08] text-white/70 hover:text-white"}`}>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
          </button>
        </div>
        <div className="relative mt-3">
          <svg className="w-4 h-4 text-white/30 absolute left-3.5 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
          <input type="text" value={search} onChange={(e) => handleSearch(e.target.value)} placeholder="Search channels" className="w-full bg-white/[0.06] border border-white/[0.08] text-white text-sm pl-10 pr-4 py-2.5 rounded-2xl placeholder:text-white/30 shadow-inner shadow-black/10 focus:outline-none focus:bg-white/[0.08] focus:border-white/15" />
        </div>
      </div>

      {msg && <div className="mx-3 mt-3 px-3 py-2 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs text-center">{msg}</div>}
      {loadError && (
        <div role="alert" className="mx-3 mt-3 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-400/20 text-rose-200 text-xs flex items-center justify-between gap-3">
          <span>{loadError}</span>
          <button type="button" onClick={() => void loadData(search)} className="font-semibold underline underline-offset-2 flex-shrink-0">
            Retry
          </button>
        </div>
      )}

      {showCreate && (
        <div className="mx-3 mt-3 p-3 rounded-2xl bg-white/[0.04] border border-white/10 backdrop-blur-xl space-y-2">
          <input type="text" placeholder="Channel name" value={createName} onChange={(e) => setCreateName(e.target.value)} autoFocus className="w-full px-4 py-2.5 rounded-full bg-white/[0.06] border border-white/[0.08] text-white text-sm placeholder:text-white/30 focus:outline-none focus:border-white/15" />
          <input type="text" placeholder="Description (optional)" value={createDesc} onChange={(e) => setCreateDesc(e.target.value)} className="w-full px-4 py-2.5 rounded-full bg-white/[0.06] border border-white/[0.08] text-white text-sm placeholder:text-white/30 focus:outline-none focus:border-white/15" />
          <div className="flex gap-2"><button onClick={handleCreate} disabled={!createName.trim()} className="flex-1 py-2.5 rounded-full bg-white text-black text-sm font-medium disabled:opacity-40 hover:bg-white/90">Create</button><button onClick={() => { setShowCreate(false); setCreateName(""); setCreateDesc(""); }} className="px-4 py-2.5 rounded-full bg-white/[0.06] border border-white/10 text-white text-sm">Cancel</button></div>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto">
        {loading ? (
          <div className="p-3 space-y-3 animate-pulse"><div className="h-16 bg-white/[0.04] rounded-2xl" /><div className="h-16 bg-white/[0.04] rounded-2xl" /></div>
        ) : (
          <>
            {personalChannel && (
              <>
                <div className="px-4 pt-4 pb-2 flex items-center gap-2"><span className="w-1 h-1 rounded-full bg-emerald-500" /><span className="text-[11px] tracking-[0.14em] uppercase font-semibold text-white/30">My channel</span></div>
                <div className="px-3">
                  <button onClick={() => onSelectChannel?.(personalChannel)} className="w-full flex items-center gap-3 p-2.5 rounded-2xl bg-gradient-to-br from-emerald-500/10 to-teal-600/10 border border-emerald-500/10 hover:border-emerald-500/20 text-left transition-colors group">
                    <div className="w-11 h-11 rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-sm font-bold text-white flex-shrink-0 overflow-hidden">{personalChannel.avatar ? <img src={resolveMediaUrl(personalChannel.avatar)} alt="" className="w-full h-full object-cover" /> : personalChannel.name.charAt(0).toUpperCase()}</div>
                    <div className="flex-1 min-w-0"><p className="text-sm font-medium text-white truncate">{personalChannel.name}</p><p className="text-xs text-white/40">{personalChannel._count?.followers || 0} followers • {personalChannel._count?.messages || 0} posts</p></div>
                    <span className="px-2.5 py-1 rounded-full bg-white text-black text-[11px] font-medium">Personal</span>
                  </button>
                </div>
              </>
            )}

            {myChannels.filter((c) => c.id !== personalChannel?.id).length > 0 && (
              <>
                <div className="px-4 pt-4 pb-2 flex items-center gap-2"><span className="w-1 h-1 rounded-full bg-violet-500" /><span className="text-[11px] tracking-[0.14em] uppercase font-semibold text-white/30">Your channels</span></div>
                <div className="px-3 space-y-1">
                  {myChannels.filter((c) => c.id !== personalChannel?.id).map((c) => (
                    <button key={c.id} onClick={() => onSelectChannel?.(c)} className="w-full flex items-center gap-3 p-2.5 rounded-2xl hover:bg-white/[0.04] border border-transparent hover:border-white/[0.06] text-left transition-colors group">
                      <div className="w-11 h-11 rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center text-sm font-bold text-white flex-shrink-0 overflow-hidden">{c.avatar ? <img src={resolveMediaUrl(c.avatar)} alt="" className="w-full h-full object-cover" /> : c.name.charAt(0).toUpperCase()}</div>
                      <div className="flex-1 min-w-0"><p className="text-sm font-medium text-white truncate">{c.name}</p><p className="text-xs text-white/40">{c._count?.followers || 0} followers • {c._count?.messages || 0} posts</p></div>
                      <svg className="w-4 h-4 text-white/20 group-hover:text-white/40" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                    </button>
                  ))}
                </div>
              </>
            )}

            {channels.length > 0 && (
              <>
                <div className="px-4 pt-4 pb-2 flex items-center gap-2"><span className="w-1 h-1 rounded-full bg-white/20" /><span className="text-[11px] tracking-[0.14em] uppercase font-semibold text-white/30">Directory</span></div>
                <div className="px-3 space-y-1 pb-3">
                  {channels.map((c) => (
                    <div key={c.id} className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.06] hover:bg-white/[0.05] transition-colors">
                      <div className="w-11 h-11 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-sm font-bold text-white flex-shrink-0 overflow-hidden">{c.avatar ? <img src={resolveMediaUrl(c.avatar)} alt="" className="w-full h-full object-cover" /> : c.name.charAt(0).toUpperCase()}</div>
                      <div className="flex-1 min-w-0"><p className="text-sm font-medium text-white truncate">{c.name}</p><p className="text-xs text-white/40">{c._count?.followers || 0} followers</p></div>
                      {c.isFollowing ? <button onClick={() => handleUnfollow(c.id)} className="px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/10 text-white/70 text-xs hover:bg-white/10">Following</button> : <button onClick={() => handleFollow(c.id)} className="px-4 py-1.5 rounded-full bg-white text-black text-xs font-medium hover:bg-white/90">Follow</button>}
                    </div>
                  ))}
                </div>
              </>
            )}

            {!personalChannel && myChannels.length === 0 && channels.length === 0 && (
              <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
                <div className="w-16 h-16 rounded-full bg-white/[0.04] border border-white/[0.06] flex items-center justify-center mb-3">
                  <svg className="w-7 h-7 text-white/20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.2} d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" /></svg>
                </div>
                <p className="text-white text-sm font-medium">No channels yet</p><p className="text-white/40 text-xs mt-1">Create or follow one to get started</p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
