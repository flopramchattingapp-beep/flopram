"use client";

import { useState, useEffect, useRef } from "react";
import { Call, User } from "@/lib/types";
import { callsApi, chatsApi, authApi } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { getNotifPrefs, setNotifPref, startRingtone, NotifPrefs } from "@/lib/notifPrefs";
import { resolveMediaUrl } from "@/lib/media";

interface CallsPanelProps {
  refreshKey?: number;
  onCallback?: (call: Call) => void;
}

type View = "main" | "scheduled" | "settings";

export default function CallsPanel({ refreshKey, onCallback }: CallsPanelProps) {
  const { user } = useAuth();
  const [calls, setCalls] = useState<Call[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<View>("main");
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [showDialer, setShowDialer] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduleTime, setScheduleTime] = useState("");
  const [scheduleUser, setScheduleUser] = useState("");
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [dialerInput, setDialerInput] = useState("");
  const [protectIpLocal, setProtectIpLocal] = useState(user?.protectIpInCalls || false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadCalls();
    loadUsers();
  }, [refreshKey]);

  useEffect(() => {
    const h = (e: Event) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setShowMenu(false);
    };
    document.addEventListener("mousedown", h);
    document.addEventListener("touchstart", h);
    return () => {
      document.removeEventListener("mousedown", h);
      document.removeEventListener("touchstart", h);
    };
  }, []);

  const loadCalls = async () => {
    try {
      const data = await callsApi.list();
      setCalls(data);
    } catch {}
    setLoading(false);
  };
  const loadUsers = async () => {
    try {
      const data = await chatsApi.users();
      setUsers(data.filter((u: User) => u.id !== user?.id));
    } catch {}
  };

  const formatDuration = (sec: number | null) => {
    if (!sec) return "—";
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  };
  const formatTime = (dateStr: string) => {
    const d = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - d.getTime();
    if (diff < 86400000) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const days = Math.floor(diff / 86400000);
    if (days < 7) return d.toLocaleDateString([], { weekday: "short" });
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  };
  const getOtherUser = (call: Call) => (call.callerId === user?.id ? call.callee : call.caller);
  const isOutgoing = (call: Call) => call.callerId === user?.id;
  const toggleFavorite = (userId: string) =>
    setFavorites((p) => (p.includes(userId) ? p.filter((id) => id !== userId) : [...p, userId]));

  const filteredCalls = calls.filter((c) => {
    if (!searchQuery) return true;
    return getOtherUser(c).username.toLowerCase().includes(searchQuery.toLowerCase());
  });
  const favoriteCalls = filteredCalls.filter((c) => favorites.includes(getOtherUser(c).id));
  const recentCalls = filteredCalls.filter((c) => !favorites.includes(getOtherUser(c).id));
  const matchedUsers = dialerInput
    ? users.filter((u) => u.username.toLowerCase().includes(dialerInput.toLowerCase())).slice(0, 4)
    : [];

  const clearCallLog = async () => {
    try {
      await callsApi.clear();
      setCalls([]);
    } catch {}
    setShowClearConfirm(false);
  };

  if (loading) {
    return (
      <div className="w-full h-full bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <div className="px-4 py-4 border-b border-white/[0.06]">
          <div className="h-6 w-20 bg-white/[0.06] rounded-full animate-pulse" />
        </div>
        <div className="flex-1 p-3 space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="flex gap-3 animate-pulse">
              <div className="w-12 h-12 rounded-full bg-white/[0.04]" />
              <div className="flex-1 space-y-2 py-2">
                <div className="h-3 w-24 bg-white/[0.06] rounded-full" />
                <div className="h-2 w-32 bg-white/[0.04] rounded-full" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (view === "settings") {
    const prefs = getNotifPrefs();
    const Toggle = ({ on, onClick }: { on: boolean; onClick: () => void }) => (
      <button onClick={onClick} className={`w-11 h-6 rounded-full relative transition-colors flex-shrink-0 ${on ? "bg-green-600" : "bg-white/[0.12]"}`}>
        <div className={`absolute top-0.5 w-5 h-5 bg-white rounded-full transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </button>
    );
    return (
      <div className="w-full h-full bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <div className="px-4 py-3 border-b border-white/[0.06] flex items-center gap-3 bg-[#050508]/80 backdrop-blur">
          <button onClick={() => setView("main")} className="w-9 h-9 rounded-full bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition-colors">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
          </button>
          <h2 className="text-[15px] font-semibold text-white tracking-tight">Call Settings</h2>
        </div>
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          <p className="px-1 pt-1 text-[11px] tracking-[0.12em] uppercase font-medium text-white/30">Incoming Calls</p>
          <div className="rounded-2xl bg-white/[0.04] border border-white/[0.06] divide-y divide-white/[0.05]">
            <div className="p-3.5 flex items-center justify-between gap-3">
              <div><p className="text-sm font-medium text-white">🔔 Ringtone</p><p className="text-xs text-white/50 mt-0.5">Sound when someone calls you</p></div>
              <Toggle on={prefs.ringtone} onClick={() => setNotifPref("ringtone", !prefs.ringtone)} />
            </div>
            <div className="p-3.5 flex items-center justify-between gap-3">
              <div><p className="text-sm font-medium text-white">📳 Vibration</p><p className="text-xs text-white/50 mt-0.5">Vibrate on incoming calls (mobile)</p></div>
              <Toggle on={prefs.vibrate} onClick={() => setNotifPref("vibrate", !prefs.vibrate)} />
            </div>
            <div className="p-3.5 flex items-center justify-between gap-3">
              <div><p className="text-sm font-medium text-white">📞 Receive calls</p><p className="text-xs text-white/50 mt-0.5">Off silently declines all incoming calls</p></div>
              <Toggle on={prefs.calls} onClick={() => setNotifPref("calls", !prefs.calls)} />
            </div>
          </div>

          <button
            onClick={() => { const stop = startRingtone({ sound: prefs.ringtone, vibrate: prefs.vibrate }); setTimeout(stop, 2600); }}
            className="w-full p-3.5 rounded-2xl bg-emerald-600/10 border border-emerald-500/20 hover:bg-emerald-600/20 transition-all flex items-center justify-between text-left"
          >
            <span className="text-sm font-medium text-emerald-400">▶ Test ringtone & vibration</span>
            <span className="text-emerald-400 text-lg leading-none">▶</span>
          </button>

          <p className="px-1 pt-2 text-[11px] tracking-[0.12em] uppercase font-medium text-white/30">Privacy</p>
          <div className="rounded-2xl bg-white/[0.04] border border-white/[0.06] divide-y divide-white/[0.05]">
            <div className="p-3.5 flex items-center justify-between gap-3">
              <div><p className="text-sm font-medium text-white">🛡️ Protect IP address</p><p className="text-xs text-white/50 mt-0.5">Relay calls through Flopram servers to hide your IP</p></div>
              <Toggle
                on={!!protectIpLocal}
                onClick={() => {
                  const next = !protectIpLocal;
                  setProtectIpLocal(next);
                  authApi.updateProfile({ protectIpInCalls: next }).catch(() => {});
                }}
              />
            </div>
          </div>
          <p className="px-1 pb-2 text-[11px] text-white/30">Changes apply instantly and are saved on this device.</p>
        </div>
      </div>
    );
  }


  if (view === "scheduled") {
    return (
      <div className="w-full h-full bg-[#050508] border-r border-white/[0.06] flex flex-col">
        <div className="px-4 py-3 border-b border-white/[0.06] flex items-center gap-3">
          <button onClick={() => setView("main")} className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-white/70 hover:text-white transition-colors">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
          </button>
          <h2 className="text-[15px] font-semibold text-white">Scheduled</h2>
        </div>
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="text-center max-w-[260px]">
            <div className="w-20 h-20 mx-auto rounded-full bg-white/[0.04] border border-white/[0.06] flex items-center justify-center mb-4">
              <svg className="w-8 h-8 text-white/20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
            </div>
            <p className="text-white font-medium text-sm">No scheduled calls</p>
            <p className="text-white/40 text-xs mt-1 leading-relaxed">Schedule calls for later and get reminded. Perfect for standups across timezones.</p>
            <button onClick={() => setView("main")} className="mt-4 px-4 py-2 rounded-full bg-white text-black text-sm font-medium hover:bg-white/90 transition-colors">Schedule a call</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full bg-[#050508] border-r border-white/[0.06] flex flex-col">
      {/* Header */}
      <div className="px-4 pt-4 pb-3 border-b border-white/[0.06] bg-[#050508]/80 backdrop-blur supports-[backdrop-filter]:bg-[#050508]/60">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-[18px] font-semibold tracking-tight text-white">Calls</h2>
            <p className="text-xs text-white/40 mt-0.5">{calls.length ? `${calls.length} recent • ${favoriteCalls.length} favorites` : "Private • Encrypted"}</p>
          </div>
          <div className="flex items-center gap-1.5">
            <button onClick={() => setShowSearch(!showSearch)} className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors ${showSearch ? "bg-white text-black border-white" : "bg-white/[0.06] border-white/[0.08] text-white/70 hover:text-white hover:bg-white/10"}`}>
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
            </button>
            <div className="relative" ref={menuRef}>
              <button onClick={() => setShowMenu(!showMenu)} className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition-colors">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" /></svg>
              </button>
              {showMenu && (
                <div className="absolute right-0 top-10 w-56 bg-[#141418] border border-white/10 rounded-2xl shadow-2xl z-50 p-1.5 backdrop-blur-xl">
                  <button onClick={() => { setShowClearConfirm(true); setShowMenu(false); }} className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.06] flex items-center gap-3 text-left transition-colors">
                    <span className="w-7 h-7 rounded-full bg-red-500/15 border border-red-500/20 flex items-center justify-center"><svg className="w-3.5 h-3.5 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg></span>
                    <span className="text-sm text-white">Clear log</span>
                  </button>
                  <button onClick={() => { setView("scheduled"); setShowMenu(false); }} className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.06] flex items-center gap-3 text-left transition-colors">
                    <span className="w-7 h-7 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center"><svg className="w-3.5 h-3.5 text-white/70" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg></span>
                    <span className="text-sm text-white">Scheduled</span>
                  </button>
                  <div className="h-px bg-white/[0.06] my-1" />
                  <button onClick={() => { setView("settings"); setShowMenu(false); }} className="w-full px-3 py-2.5 rounded-xl hover:bg-white/[0.06] flex items-center gap-3 text-left transition-colors">
                    <span className="w-7 h-7 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center"><svg className="w-3.5 h-3.5 text-white/70" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg></span>
                    <span className="text-sm text-white">Settings</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {showSearch && (
          <div className="mt-3 relative">
            <svg className="w-4 h-4 text-white/30 absolute left-3.5 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
            <input type="text" placeholder="Search calls, people" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} autoFocus className="w-full bg-white/[0.06] border border-white/[0.08] text-white text-sm pl-10 pr-4 py-2.5 rounded-full placeholder:text-white/30 focus:outline-none focus:bg-white/[0.08] focus:border-white/15 transition-colors" />
          </div>
        )}

        <div className="mt-3 grid grid-cols-3 gap-2">
          <button onClick={() => setShowDialer(!showDialer)} className={`flex items-center justify-center gap-1.5 py-2.5 rounded-full text-sm font-medium border transition-all active:scale-[0.98] ${showDialer ? "bg-white text-black border-white" : "bg-[#1a1a1e] text-white border-white/10 hover:bg-white/[0.06]"}`}>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg> New
          </button>
          <button onClick={() => setShowSchedule(!showSchedule)} className={`flex items-center justify-center gap-1.5 py-2.5 rounded-full text-sm font-medium border transition-all active:scale-[0.98] ${showSchedule ? "bg-white text-black border-white" : "bg-white/[0.06] text-white border-white/10 hover:bg-white/10"}`}>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg> Schedule
          </button>
          <button onClick={() => setShowDialer(!showDialer)} className="flex items-center justify-center gap-1.5 py-2.5 rounded-full bg-white/[0.06] text-white border border-white/10 hover:bg-white/10 text-sm font-medium transition-all active:scale-[0.98]">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" /></svg> Keypad
          </button>
        </div>
      </div>

      {showDialer && (
        <div className="mx-3 mt-3 p-3 rounded-2xl bg-[#141418] border border-white/10 shadow-xl">
          <div className="flex items-center gap-2">
            <div className="flex-1 relative">
              <input type="text" placeholder="Name, phone" value={dialerInput} onChange={(e) => setDialerInput(e.target.value)} className="w-full bg-white/[0.06] border border-white/[0.08] text-white text-sm px-4 py-2.5 rounded-full placeholder:text-white/30 focus:outline-none focus:border-white/15" />
              {dialerInput && <button onClick={() => setDialerInput((p) => p.slice(0, -1))} className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white/10 flex items-center justify-center text-white/60 hover:text-white"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2M3 12l6.414 6.414a2 2 0 001.414.586H19a2 2 0 002-2V7a2 2 0 00-2-2h-8.172a2 2 0 00-1.414.586L3 12z" /></svg></button>}
            </div>
            <button onClick={() => { setShowDialer(false); setDialerInput(""); }} className="w-9 h-9 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-white/60 hover:text-white"><svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button>
          </div>
          {matchedUsers.length > 0 && (
            <div className="mt-2 rounded-xl overflow-hidden border border-white/10 bg-black/20">
              {matchedUsers.map((u) => (
                <button key={u.id} onClick={() => { setDialerInput(u.username); }} className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-white/[0.04] text-left transition-colors">
                  <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-xs font-bold text-white">{u.username.charAt(0).toUpperCase()}</div>
                  <span className="text-sm text-white">{u.username}</span>
                  <span className="ml-auto w-7 h-7 rounded-full bg-[#25d366] flex items-center justify-center"><svg className="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" /></svg></span>
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-3 gap-2 mt-3">
            {[
              { d: "1", l: "" }, { d: "2", l: "ABC" }, { d: "3", l: "DEF" },
              { d: "4", l: "GHI" }, { d: "5", l: "JKL" }, { d: "6", l: "MNO" },
              { d: "7", l: "PQRS" }, { d: "8", l: "TUV" }, { d: "9", l: "WXYZ" },
              { d: "*", l: "" }, { d: "0", l: "+" }, { d: "#", l: "" },
            ].map((k) => (
              <button key={k.d} onClick={() => setDialerInput((p) => p + k.d)} className="py-3 rounded-2xl bg-white/[0.04] border border-white/[0.06] hover:bg-white/[0.08] hover:border-white/10 active:scale-[0.97] transition-all">
                <span className="text-lg font-medium text-white leading-none">{k.d}</span>{k.l && <span className="block text-[10px] tracking-[0.14em] text-white/30 font-medium -mt-0.5">{k.l}</span>}
              </button>
            ))}
          </div>
          <button onClick={() => setShowDialer(false)} className="mt-3 w-full py-2.5 rounded-full bg-[#25d366] text-white font-medium hover:bg-[#20bd5a] active:scale-[0.98] transition-all flex items-center justify-center gap-2">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" /></svg> Call
          </button>
        </div>
      )}

      {showSchedule && (
        <div className="mx-3 mt-3 p-4 rounded-2xl bg-[#141418] border border-white/10 shadow-xl">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-semibold text-white">Schedule a call</p>
            <button onClick={() => setShowSchedule(false)} className="w-7 h-7 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-white/50 hover:text-white"><svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg></button>
          </div>
          <select value={scheduleUser} onChange={(e) => setScheduleUser(e.target.value)} className="w-full bg-white/[0.06] border border-white/[0.08] text-white text-sm px-3 py-2.5 rounded-xl focus:outline-none focus:border-white/15">
            <option value="" className="bg-[#141418]">Select contact…</option>
            {users.map((u) => <option key={u.id} value={u.id} className="bg-[#141418]">{u.username}</option>)}
          </select>
          <input type="datetime-local" value={scheduleTime} onChange={(e) => setScheduleTime(e.target.value)} className="mt-2 w-full bg-white/[0.06] border border-white/[0.08] text-white text-sm px-3 py-2.5 rounded-xl focus:outline-none focus:border-white/15" />
          <button onClick={() => { if (scheduleUser && scheduleTime) { setScheduleUser(""); setScheduleTime(""); setShowSchedule(false); } }} className="mt-3 w-full py-2.5 rounded-full bg-white text-black text-sm font-semibold hover:bg-white/90 active:scale-[0.98] transition-all">Schedule</button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        {calls.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
            <div className="w-20 h-20 rounded-full bg-white/[0.04] border border-white/[0.06] flex items-center justify-center mb-4">
              <svg className="w-8 h-8 text-white/20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" /></svg>
            </div>
            <p className="text-white font-medium text-sm">No recent calls</p>
            <p className="text-white/40 text-xs mt-1 max-w-[220px] leading-relaxed">Calls you make and receive will appear here. Start from any chat.</p>
            <button onClick={() => setShowDialer(true)} className="mt-4 px-4 py-2 rounded-full bg-white text-black text-sm font-medium hover:bg-white/90 transition-colors">Open dialer</button>
          </div>
        ) : (
          <>
            {favoriteCalls.length > 0 && (
              <>
                <div className="px-4 pt-4 pb-2 flex items-center gap-2"><span className="w-1 h-1 rounded-full bg-amber-400" /><span className="text-[11px] tracking-[0.14em] uppercase font-semibold text-white/30">Favorites</span></div>
                {favoriteCalls.map((call) => {
                  const other = getOtherUser(call);
                  const missed = call.status === "missed";
                  const outgoing = isOutgoing(call);
                  return (
                    <button key={call.id} onClick={() => onCallback?.(call)} className="w-full px-3 py-1 text-left group">
                      <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-amber-500/[0.06] border border-amber-500/10 group-hover:bg-amber-500/[0.08] group-hover:border-amber-500/15 transition-colors">
                        <div className="relative flex-shrink-0">
                          <div className="w-11 h-11 rounded-full bg-gradient-to-br from-zinc-700 to-zinc-900 border border-white/10 flex items-center justify-center text-sm font-bold text-white overflow-hidden">
                            {other.avatar ? <img src={resolveMediaUrl(other.avatar)} alt="" className="w-full h-full object-cover" /> : other.username.charAt(0).toUpperCase()}
                          </div>
                          <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-amber-400 border-2 border-[#050508] flex items-center justify-center"><svg className="w-3 h-3 text-black" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" /></svg></span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className={`text-sm font-medium truncate ${missed ? "text-red-400" : "text-white"}`}>{other.username}</p>
                          <p className={`text-xs flex items-center gap-1 ${missed ? "text-red-400/80" : "text-white/40"}`}>{call.type === "video" ? "Video" : "Voice"} • {outgoing ? "Outgoing" : "Incoming"}{call.duration ? ` • ${formatDuration(call.duration)}` : ""}</p>
                        </div>
                        <span className="text-xs text-white/30 ml-2 flex-shrink-0">{formatTime(call.createdAt)}</span>
                      </div>
                    </button>
                  );
                })}
              </>
            )}

            <div className="px-4 pt-4 pb-2 flex items-center gap-2">
              <span className="w-1 h-1 rounded-full bg-white/20" />
              <span className="text-[11px] tracking-[0.14em] uppercase font-semibold text-white/30">Recent</span>
              <span className="ml-auto text-xs text-white/20">{recentCalls.length}</span>
            </div>
            {recentCalls.map((call) => {
              const other = getOtherUser(call);
              const missed = call.status === "missed";
              const outgoing = isOutgoing(call);
              return (
                <button key={call.id} onClick={() => onCallback?.(call)} className="w-full px-3 py-0.5 text-left group">
                  <div className="flex items-center gap-3 p-2.5 rounded-2xl hover:bg-white/[0.04] border border-transparent hover:border-white/[0.06] transition-colors">
                    <div className="w-11 h-11 rounded-full bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-sm font-bold text-white overflow-hidden flex-shrink-0">
                      {other.avatar ? <img src={resolveMediaUrl(other.avatar)} alt="" className="w-full h-full object-cover" /> : other.username.charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className={`text-sm font-medium truncate ${missed ? "text-red-400" : "text-white"}`}>{other.username}</p>
                        {missed && <span className="w-1.5 h-1.5 rounded-full bg-red-500 flex-shrink-0" />}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 ${missed ? "bg-red-500/15 text-red-400" : "bg-emerald-500/15 text-emerald-400"}`}>
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            {call.type === "video" ? (
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                            ) : outgoing ? (
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                            ) : (
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 8l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2M5 3a2 2 0 00-2 2v1c0 8.284 6.716 15 15 15h1a2 2 0 002-2v-3.28a1 1 0 00-.684-.948l-4.493-1.498a1 1 0 00-1.21.502l-1.13 2.257a11.042 11.042 0 01-5.516-5.517l2.257-1.128a1 1 0 00.502-1.21L9.228 3.683A1 1 0 008.279 3H5z" />
                            )}
                          </svg>
                        </span>
                        <span className={`text-xs ${missed ? "text-red-400" : "text-white/40"}`}>{missed ? "Missed" : outgoing ? "Outgoing" : "Incoming"}</span>
                        {call.duration ? <span className="text-xs text-white/20">• {formatDuration(call.duration)}</span> : null}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button onClick={(e) => { e.stopPropagation(); toggleFavorite(other.id); }} className={`w-7 h-7 rounded-full border flex items-center justify-center transition-colors ${favorites.includes(other.id) ? "bg-amber-400 border-amber-400 text-black" : "bg-white/[0.04] border-white/10 text-white/20 hover:text-amber-400 hover:border-amber-400/30"}`}>
                        <svg className="w-3.5 h-3.5" fill={favorites.includes(other.id) ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" /></svg>
                      </button>
                      <span className="text-xs text-white/30 w-[52px] text-right">{formatTime(call.createdAt)}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </>
        )}
      </div>

      {showClearConfirm && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-[#141418] border border-white/10 rounded-3xl p-6 w-full max-w-sm shadow-2xl">
            <div className="w-12 h-12 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center mx-auto mb-3">
              <svg className="w-6 h-6 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
            </div>
            <h3 className="text-white font-semibold text-center">Clear call log?</h3>
            <p className="text-white/50 text-sm text-center mt-1 leading-relaxed">This will permanently delete all call history. This cannot be undone.</p>
            <div className="flex gap-2 mt-6">
              <button onClick={() => setShowClearConfirm(false)} className="flex-1 py-3 rounded-full bg-white/[0.06] border border-white/10 text-white text-sm font-medium hover:bg-white/10 transition-colors">Cancel</button>
              <button onClick={clearCallLog} className="flex-1 py-3 rounded-full bg-red-500 text-white text-sm font-medium hover:bg-red-600 transition-colors">Clear all</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
