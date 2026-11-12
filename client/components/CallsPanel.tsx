"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { Call, User } from "@/lib/types";
import { callsApi, chatsApi, authApi, requestErrorMessage } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { getNotifPrefs, setNotifPref, startRingtone } from "@/lib/notifPrefs";
import { resolveMediaUrl } from "@/lib/media";
import {
  Search,
  Phone,
  Video,
  Star,
  X,
  ArrowDownLeft,
  ArrowUpRight,
  PhoneMissed,
  Mic,
  Clock,
  Settings2,
  Trash2,
  ChevronRight,
  PhoneCall,
} from "lucide-react";

interface CallsPanelProps {
  refreshKey?: number;
  onCallback?: (call: Call) => void;
  onStartCall?: (targetUserId: string, type: "voice" | "video") => void;
}

type View = "main" | "settings";
type Tab = "recent" | "contacts" | "favorites";

const FAV_KEY = "flopram.call.favorites";

function loadFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAV_KEY);
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export default function CallsPanel({ refreshKey, onCallback, onStartCall }: CallsPanelProps) {
  const { user } = useAuth();
  const [calls, setCalls] = useState<Call[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [view, setView] = useState<View>("main");
  const [tab, setTab] = useState<Tab>("recent");
  const [searchQuery, setSearchQuery] = useState("");
  const [favorites, setFavorites] = useState<string[]>(() => (typeof window === "undefined" ? [] : loadFavorites()));
  const [users, setUsers] = useState<User[]>([]);
  const [showStartCall, setShowStartCall] = useState(false);
  const [sheetQuery, setSheetQuery] = useState("");
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [protectIpLocal, setProtectIpLocal] = useState(user?.protectIpInCalls || false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadCalls();
    loadUsers();
  }, [refreshKey]);

  useEffect(() => {
    try {
      localStorage.setItem(FAV_KEY, JSON.stringify(favorites));
    } catch {}
  }, [favorites]);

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
    setLoading(true);
    setLoadError("");
    try {
      const data = await callsApi.list();
      setCalls(Array.isArray(data) ? data : []);
    } catch (error) {
      setLoadError(requestErrorMessage(error, "Could not load call history."));
    } finally {
      setLoading(false);
    }
  };
  const loadUsers = async () => {
    try {
      const data = await chatsApi.users();
      setUsers((Array.isArray(data) ? data : []).filter((u: User) => u.id !== user?.id));
    } catch (error) {
      setLoadError(requestErrorMessage(error, "Could not load contacts."));
    }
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
    if (diff < 0) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    if (diff < 86400000) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const days = Math.floor(diff / 86400000);
    if (days < 7) return d.toLocaleDateString([], { weekday: "short" });
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  };
  const getOtherUser = (call: Call) => (call.callerId === user?.id ? call.callee : call.caller);
  const isOutgoing = (call: Call) => call.callerId === user?.id;
  const isMissed = (call: Call) => call.status === "missed";
  const toggleFavorite = (userId: string) =>
    setFavorites((p) => (p.includes(userId) ? p.filter((id) => id !== userId) : [...p, userId]));

  const startCall = (targetUserId: string, type: "voice" | "video") => {
    setShowStartCall(false);
    if (onStartCall) onStartCall(targetUserId, type);
  };

  const q = searchQuery.trim().toLowerCase();
  const filteredCalls = useMemo(
    () => calls.filter((c) => !q || getOtherUser(c)?.username?.toLowerCase().includes(q)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [calls, searchQuery, user?.id]
  );
  const favoriteUsers = useMemo(
    () => users.filter((u) => favorites.includes(u.id)),
    [users, favorites]
  );
  const visibleContacts = useMemo(() => {
    const cq = (tab === "contacts" ? q : sheetQuery.trim().toLowerCase());
    if (!cq) return users;
    return users.filter((u) => u.username.toLowerCase().includes(cq));
  }, [users, q, sheetQuery, tab]);

  const missedCount = useMemo(() => calls.filter((c) => isMissed(c)).length, [calls, user?.id]);

  const clearCallLog = async () => {
    try {
      await callsApi.clear();
      setCalls([]);
      setShowClearConfirm(false);
    } catch (error) {
      setLoadError(requestErrorMessage(error, "Could not clear call history."));
    }
  };

  /* ---------- elegant direction indicator ---------- */
  const DirectionMark = ({ call }: { call: Call }) => {
    const missed = isMissed(call);
    const outgoing = isOutgoing(call);
    if (missed) {
      return (
        <span className="w-6 h-6 rounded-full bg-rose-500/12 border border-rose-400/25 flex items-center justify-center flex-shrink-0" title="Missed">
          <PhoneMissed className="w-3 h-3 text-rose-300" />
        </span>
      );
    }
    if (outgoing) {
      return (
        <span className="w-6 h-6 rounded-full bg-cyan-400/10 border border-cyan-300/20 flex items-center justify-center flex-shrink-0" title="Outgoing">
          <ArrowUpRight className="w-3 h-3 text-cyan-200" />
        </span>
      );
    }
    return (
      <span className="w-6 h-6 rounded-full bg-emerald-400/10 border border-emerald-300/20 flex items-center justify-center flex-shrink-0" title="Incoming">
        <ArrowDownLeft className="w-3 h-3 text-emerald-300" />
      </span>
    );
  };

  const CallTypeChip = ({ type }: { type: string }) => (
    <span className="inline-flex items-center gap-1 text-[11px] text-white/45">
      {type === "video" ? <Video className="w-3 h-3" /> : <Phone className="w-3 h-3" />}
      {type === "video" ? "Video" : "Voice"}
    </span>
  );

  const PersonAvatar = ({ name, avatar, size = "md", online }: { name: string; avatar?: string | null; size?: "md" | "sm"; online?: boolean }) => (
    <span className="relative flex-shrink-0">
      <span
        className={`${
          size === "md" ? "w-11 h-11 text-sm" : "w-10 h-10 text-[13px]"
        } rounded-full bg-gradient-to-br from-[#2f7bff]/50 to-[#7c3aed]/50 border border-white/10 flex items-center justify-center font-bold text-white overflow-hidden block`}
      >
        {avatar ? (
          <img src={resolveMediaUrl(avatar)} alt="" className="w-full h-full object-cover" loading="lazy" />
        ) : (
          (name || "?").charAt(0).toUpperCase()
        )}
      </span>
      {online !== undefined && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#04060d] ${online ? "bg-emerald-400" : "bg-white/25"}`}
        />
      )}
    </span>
  );

  const QuickCallButtons = ({ targetUserId, small }: { targetUserId: string; small?: boolean }) => {
    if (!onStartCall) return null;
    const cls = small ? "w-8 h-8" : "w-9 h-9";
    return (
      <span className="flex items-center gap-1.5 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
        <button
          onClick={() => startCall(targetUserId, "voice")}
          aria-label="Voice call"
          title="Voice call"
          className={`${cls} rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/65 hover:text-white hover:border-cyan-300/30 hover:bg-cyan-400/10 active:scale-95 transition-all`}
        >
          <Phone className="w-4 h-4" />
        </button>
        <button
          onClick={() => startCall(targetUserId, "video")}
          aria-label="Video call"
          title="Video call"
          className={`${cls} rounded-full bg-gradient-to-br from-[#2f7bff]/25 to-[#22d3ee]/20 border border-cyan-300/25 flex items-center justify-center text-cyan-100 hover:brightness-125 active:scale-95 transition-all`}
        >
          <Video className="w-4 h-4" />
        </button>
      </span>
    );
  };

  /* ---------- settings view (real device + privacy prefs) ---------- */
  if (view === "settings") {
    const prefs = getNotifPrefs();
    const Toggle = ({ on, onClick }: { on: boolean; onClick: () => void }) => (
      <button onClick={onClick} className={`w-11 h-6 rounded-full relative transition-colors flex-shrink-0 ${on ? "bg-[#2f7bff]" : "bg-white/[0.12]"}`}>
        <div className={`absolute top-0.5 w-5 h-5 bg-white rounded-full transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </button>
    );
    return (
      <div className="w-full h-full bg-[#04060d] border-r border-white/[0.06] flex flex-col relative overflow-hidden">
        <div className="px-4 py-3 border-b border-white/[0.06] flex items-center gap-3 bg-[#04060d]/80 backdrop-blur relative">
          <button onClick={() => setView("main")} aria-label="Back to calls" className="w-9 h-9 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 active:scale-95 transition-all">
            <ChevronRight className="w-4 h-4 rotate-180" />
          </button>
          <h2 className="text-[15px] font-semibold text-white tracking-tight">Call settings</h2>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-2 relative">
          <p className="px-1 pt-1 text-[11px] tracking-[0.14em] uppercase font-bold text-white/30">Incoming calls</p>
          <div className="rounded-3xl bg-white/[0.03] border border-white/[0.07] divide-y divide-white/[0.05]">
            <div className="p-4 flex items-center justify-between gap-3">
              <div><p className="text-sm font-medium text-white">Ringtone</p><p className="text-xs text-white/45 mt-0.5">Sound when someone calls you</p></div>
              <Toggle on={prefs.ringtone} onClick={() => setNotifPref("ringtone", !prefs.ringtone)} />
            </div>
            <div className="p-4 flex items-center justify-between gap-3">
              <div><p className="text-sm font-medium text-white">Vibration</p><p className="text-xs text-white/45 mt-0.5">Vibrate on incoming calls (mobile)</p></div>
              <Toggle on={prefs.vibrate} onClick={() => setNotifPref("vibrate", !prefs.vibrate)} />
            </div>
            <div className="p-4 flex items-center justify-between gap-3">
              <div><p className="text-sm font-medium text-white">Receive calls</p><p className="text-xs text-white/45 mt-0.5">Off silently declines all incoming calls</p></div>
              <Toggle on={prefs.calls} onClick={() => setNotifPref("calls", !prefs.calls)} />
            </div>
          </div>

          <button
            onClick={() => { const stop = startRingtone({ sound: prefs.ringtone, vibrate: prefs.vibrate }); setTimeout(stop, 2600); }}
            className="w-full p-4 rounded-3xl bg-cyan-400/[0.07] border border-cyan-300/20 hover:bg-cyan-400/[0.12] transition-all flex items-center justify-between text-left"
          >
            <span className="text-sm font-medium text-cyan-200">Test ringtone & vibration</span>
            <PhoneCall className="w-4 h-4 text-cyan-200" />
          </button>

          <p className="px-1 pt-2 text-[11px] tracking-[0.14em] uppercase font-bold text-white/30">Privacy</p>
          <div className="rounded-3xl bg-white/[0.03] border border-white/[0.07]">
            <div className="p-4 flex items-center justify-between gap-3">
              <div><p className="text-sm font-medium text-white">Protect IP address</p><p className="text-xs text-white/45 mt-0.5">Relay calls through Flopram servers to hide your IP</p></div>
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

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "recent", label: "Recent", count: calls.length || undefined },
    { id: "contacts", label: "Contacts", count: users.length || undefined },
    { id: "favorites", label: "Favorites", count: favorites.length || undefined },
  ];

  return (
    <div className="w-full h-full bg-[#04060d] border-r border-white/[0.06] flex flex-col relative overflow-hidden">
      <div className="absolute inset-0 pointer-events-none">
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(100% 45% at 50% -5%, rgba(47,123,255,0.1), transparent 60%), radial-gradient(70% 35% at 95% 105%, rgba(34,211,238,0.06), transparent 60%), linear-gradient(180deg, #070b16 0%, #04060d 60%, #020409 100%)",
          }}
        />
      </div>

      <div className="relative px-4 sm:px-5 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-2 flex-shrink-0">
        <div className="flex items-center gap-2">
          <button
            onClick={() => { setSheetQuery(""); setShowStartCall(true); }}
            className="flex-1 min-w-0 h-11 rounded-full bg-gradient-to-r from-[#2f7bff] via-[#0ea5e9] to-[#22d3ee] text-white text-[14px] font-semibold flex items-center justify-center gap-2 hover:brightness-110 active:scale-[0.99] transition-all shadow-[0_14px_36px_-10px_rgba(47,123,255,0.5)]"
          >
            <PhoneCall className="w-4 h-4" />
            Start Call
          </button>
          <div className="relative flex-shrink-0" ref={menuRef}>
            <button onClick={() => setShowMenu(!showMenu)} aria-label="Call options" className="w-11 h-11 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 active:scale-95 transition-all">
              <Settings2 className="w-[18px] h-[18px]" />
            </button>
            {showMenu && (
              <div className="absolute right-0 top-12 w-56 bg-[#0b1120]/95 border border-white/10 rounded-3xl shadow-2xl z-50 p-1.5 backdrop-blur-2xl animate-pop-in">
                <button onClick={() => { setShowClearConfirm(true); setShowMenu(false); }} className="w-full px-3 py-2.5 rounded-2xl hover:bg-white/[0.06] flex items-center gap-3 text-left transition-colors">
                  <span className="w-8 h-8 rounded-full bg-rose-500/12 border border-rose-400/20 flex items-center justify-center"><Trash2 className="w-4 h-4 text-rose-300" /></span>
                  <span className="text-sm text-white">Clear log</span>
                </button>
                <button onClick={() => { setView("settings"); setShowMenu(false); }} className="w-full px-3 py-2.5 rounded-2xl hover:bg-white/[0.06] flex items-center gap-3 text-left transition-colors">
                  <span className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center"><Settings2 className="w-4 h-4 text-white/70" /></span>
                  <span className="text-sm text-white">Call settings</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* top tabs */}
        <div className="mt-2 flex gap-1 p-1 rounded-full bg-white/[0.04] border border-white/[0.07]">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-full text-[13px] font-semibold transition-all active:scale-[0.98] ${
                tab === t.id
                  ? "bg-white/[0.1] border border-white/10 text-white shadow-[0_6px_18px_-8px_rgba(47,123,255,0.35)]"
                  : "text-white/45 hover:text-white/75 border border-transparent"
              }`}
            >
              {t.label}
              {typeof t.count === "number" && (
                <span className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded-full ${tab === t.id ? "bg-white/15 text-white" : "bg-white/[0.06] text-white/40"}`}>
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="relative mt-2">
          <Search className="w-4 h-4 text-white/30 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={tab === "contacts" ? "Search contacts…" : tab === "favorites" ? "Search favorites…" : "Search calls…"}
            className="w-full pl-10 pr-4 py-2.5 rounded-full bg-white/[0.05] border border-white/[0.08] text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-300/40 focus:bg-white/[0.07]"
          />
        </div>
      </div>

      {/* body */}
      <div className="relative flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 pb-8">
        {loadError && (
          <div role="alert" className="mt-3 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-400/20 text-rose-200 text-xs flex items-center justify-between gap-3">
            <span>{loadError}</span>
            <button type="button" onClick={() => { void loadCalls(); void loadUsers(); }} className="font-semibold underline underline-offset-2 flex-shrink-0">
              Retry
            </button>
          </div>
        )}
        {loading ? (
          <div className="space-y-2.5 pt-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex items-center gap-3 p-3 rounded-3xl bg-white/[0.03] border border-white/[0.06] animate-pulse">
                <div className="w-11 h-11 rounded-full bg-white/[0.06]" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-28 bg-white/[0.07] rounded-full" />
                  <div className="h-2 w-40 bg-white/[0.05] rounded-full" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <>
            {tab === "recent" && (
              <>
                {filteredCalls.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-14 px-6 text-center">
                    <span className="w-16 h-16 rounded-full bg-gradient-to-br from-[#2f7bff]/20 to-[#22d3ee]/15 border border-white/10 flex items-center justify-center mb-4">
                      <Clock className="w-7 h-7 text-cyan-200/70" />
                    </span>
                    <p className="text-white text-[15px] font-semibold">{q ? `No calls match “${searchQuery.trim()}”` : "No recent calls"}</p>
                    <p className="text-white/40 text-xs mt-1 max-w-[230px] leading-relaxed">
                      {q ? "Try another name." : "Calls you make and receive will land here."}
                    </p>
                    {!q && onStartCall && (
                      <button onClick={() => setShowStartCall(true)} className="mt-4 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#2f7bff] to-[#0ea5e9] text-white text-[13px] font-semibold hover:brightness-110 active:scale-95 transition-all">
                        Start your first call
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2 pt-1">
                    {filteredCalls.map((call) => {
                      const other = getOtherUser(call);
                      if (!other) return null;
                      const missed = isMissed(call);
                      const outgoing = isOutgoing(call);
                      const fav = favorites.includes(other.id);
                      return (
                        <div
                          key={call.id}
                          onClick={() => onCallback?.(call)}
                          className={`flex items-center gap-3 p-3 rounded-3xl border transition-colors animate-rise ${
                            missed
                              ? "bg-rose-500/[0.05] border-rose-400/15"
                              : "bg-white/[0.03] border-white/[0.06] hover:border-cyan-300/20"
                          }`}
                        >
                          <PersonAvatar name={other.username} avatar={other.avatar} online={(other as any).online} />
                          <div className="flex-1 min-w-0">
                            <p className={`text-sm font-semibold truncate ${missed ? "text-rose-200" : "text-white"}`}>
                              {other.username}
                            </p>
                            <div className="flex items-center gap-1.5 mt-1">
                              <DirectionMark call={call} />
                              <span className={`text-[11px] font-medium ${missed ? "text-rose-300/90" : "text-white/50"}`}>
                                {missed ? "Missed" : outgoing ? "Outgoing" : "Incoming"}
                              </span>
                              <CallTypeChip type={call.type} />
                              <span className="text-[11px] text-white/30 tabular-nums">· {formatDuration(call.duration)}</span>
                            </div>
                          </div>
                          <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                            <span className="text-[11px] text-white/35 tabular-nums">{formatTime(call.createdAt)}</span>
                            <span className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                              <button
                                onClick={() => toggleFavorite(other.id)}
                                aria-label={fav ? "Remove from favorites" : "Add to favorites"}
                                className={`w-8 h-8 rounded-full border flex items-center justify-center transition-all active:scale-95 ${
                                  fav ? "bg-amber-400/15 border-amber-300/30 text-amber-300" : "bg-white/[0.04] border-white/10 text-white/25 hover:text-amber-300 hover:border-amber-300/30"
                                }`}
                              >
                                <Star className="w-3.5 h-3.5" fill={fav ? "currentColor" : "none"} />
                              </button>
                              <QuickCallButtons targetUserId={other.id} small />
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {tab === "contacts" && (
              <>
                {visibleContacts.length === 0 ? (
                  <div className="py-14 text-center">
                    <p className="text-white text-sm font-medium">{q ? `No contacts match “${searchQuery.trim()}”` : "No contacts yet"}</p>
                    <p className="text-white/35 text-xs mt-1">New people you chat with show up here.</p>
                  </div>
                ) : (
                  <div className="pt-1 rounded-3xl bg-white/[0.02] border border-white/[0.06] divide-y divide-white/[0.05] overflow-hidden">
                    {visibleContacts.map((u) => {
                      const fav = favorites.includes(u.id);
                      return (
                        <div key={u.id} className="flex items-center gap-3 p-3 hover:bg-white/[0.03] transition-colors">
                          <PersonAvatar name={u.username} avatar={u.avatar} online={u.online} />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-white truncate">{u.username}</p>
                            <p className="text-[11px] text-white/40">{u.online ? "Online" : "Offline"}</p>
                          </div>
                          <button
                            onClick={() => toggleFavorite(u.id)}
                            aria-label={fav ? "Remove from favorites" : "Add to favorites"}
                            className={`w-8 h-8 rounded-full border flex items-center justify-center transition-all active:scale-95 flex-shrink-0 ${
                              fav ? "bg-amber-400/15 border-amber-300/30 text-amber-300" : "bg-white/[0.04] border-white/10 text-white/25 hover:text-amber-300 hover:border-amber-300/30"
                            }`}
                          >
                            <Star className="w-3.5 h-3.5" fill={fav ? "currentColor" : "none"} />
                          </button>
                          <QuickCallButtons targetUserId={u.id} />
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {tab === "favorites" && (
              <>
                {favoriteUsers.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-14 px-6 text-center">
                    <span className="w-16 h-16 rounded-full bg-amber-400/10 border border-amber-300/20 flex items-center justify-center mb-4">
                      <Star className="w-7 h-7 text-amber-300/80" />
                    </span>
                    <p className="text-white text-[15px] font-semibold">No favorites yet</p>
                    <p className="text-white/40 text-xs mt-1 max-w-[230px] leading-relaxed">
                      Star the people you call most — they will wait for you here.
                    </p>
                    <button onClick={() => setTab("contacts")} className="mt-4 px-5 py-2.5 rounded-full bg-white/[0.07] border border-white/10 text-white text-[13px] font-semibold hover:bg-white/[0.12] active:scale-95 transition-all">
                      Browse contacts
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2 pt-1">
                    {favoriteUsers
                      .filter((u) => !q || u.username.toLowerCase().includes(q))
                      .map((u) => (
                        <div key={u.id} className="flex items-center gap-3 p-3.5 rounded-3xl bg-gradient-to-br from-amber-400/[0.07] to-transparent border border-amber-300/15 animate-rise">
                          <PersonAvatar name={u.username} avatar={u.avatar} online={u.online} />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-white truncate">{u.username}</p>
                            <p className="text-[11px] text-white/40 flex items-center gap-1">
                              <Mic className="w-3 h-3" /> Tap to call
                            </p>
                          </div>
                          {onStartCall ? (
                            <span className="flex items-center gap-1.5 flex-shrink-0">
                              <button
                                onClick={() => startCall(u.id, "voice")}
                                aria-label={`Voice call ${u.username}`}
                                className="h-10 px-4 rounded-full bg-white/[0.07] border border-white/10 flex items-center gap-1.5 text-white text-[13px] font-semibold hover:bg-white/[0.12] active:scale-95 transition-all"
                              >
                                <Phone className="w-4 h-4" /> Call
                              </button>
                              <button
                                onClick={() => startCall(u.id, "video")}
                                aria-label={`Video call ${u.username}`}
                                className="w-10 h-10 rounded-full bg-gradient-to-br from-[#2f7bff] to-[#0ea5e9] flex items-center justify-center text-white hover:brightness-110 active:scale-95 transition-all shadow-[0_8px_20px_-8px_rgba(47,123,255,0.8)]"
                              >
                                <Video className="w-4 h-4" />
                              </button>
                            </span>
                          ) : null}
                          <button
                            onClick={() => toggleFavorite(u.id)}
                            aria-label="Remove from favorites"
                            className="w-8 h-8 rounded-full bg-amber-400/15 border border-amber-300/30 flex items-center justify-center text-amber-300 active:scale-95 transition-all flex-shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>

      {/* Start Call sheet */}
      {showStartCall && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" onClick={() => setShowStartCall(false)} role="dialog" aria-label="Start a call">
          <div className="absolute inset-0 bg-black/65 backdrop-blur-sm" />
          <div
            className="relative w-full sm:max-w-md bg-[#0b1120] border-t border-white/10 rounded-t-[28px] p-4 pb-8 animate-sheet-up max-h-[75vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1.5 bg-white/15 rounded-full mx-auto mb-4 flex-shrink-0" />
            <div className="flex items-center gap-3 mb-3 flex-shrink-0">
              <span className="w-10 h-10 rounded-full bg-gradient-to-br from-[#2f7bff] to-[#22d3ee] flex items-center justify-center flex-shrink-0">
                <PhoneCall className="w-5 h-5 text-white" />
              </span>
              <div>
                <p className="text-white font-semibold text-[15px]">Start Call</p>
                <p className="text-white/40 text-xs">Choose who to ring</p>
              </div>
              <button onClick={() => setShowStartCall(false)} aria-label="Close" className="ml-auto w-8 h-8 rounded-full bg-white/[0.06] flex items-center justify-center text-white/60 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="relative mb-2 flex-shrink-0">
              <Search className="w-4 h-4 text-white/30 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={sheetQuery}
                onChange={(e) => setSheetQuery(e.target.value)}
                placeholder="Search contacts…"
                autoFocus
                className="w-full pl-10 pr-4 py-2.5 rounded-full bg-white/[0.05] border border-white/10 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-300/40"
              />
            </div>
            <div className="overflow-y-auto min-h-0">
              {users
                .filter((u) => !sheetQuery.trim() || u.username.toLowerCase().includes(sheetQuery.trim().toLowerCase()))
                .slice(0, 30).map((u) => (
                  <div key={u.id} className="flex items-center gap-3 p-2.5 rounded-2xl hover:bg-white/[0.04]">
                    <PersonAvatar name={u.username} avatar={u.avatar} size="sm" online={u.online} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-white truncate">{u.username}</p>
                      <p className="text-[11px] text-white/40">{u.online ? "Online" : "Offline"}</p>
                    </div>
                    <span className="flex items-center gap-1.5 flex-shrink-0">
                      <button onClick={() => startCall(u.id, "voice")} aria-label={`Voice call ${u.username}`} className="h-9 px-4 rounded-full bg-white/[0.07] border border-white/10 flex items-center gap-1.5 text-white text-[13px] font-semibold hover:bg-white/[0.12] active:scale-95 transition-all">
                        <Phone className="w-4 h-4" /> Voice
                      </button>
                      <button onClick={() => startCall(u.id, "video")} aria-label={`Video call ${u.username}`} className="w-9 h-9 rounded-full bg-gradient-to-br from-[#2f7bff] to-[#0ea5e9] flex items-center justify-center text-white hover:brightness-110 active:scale-95 transition-all">
                        <Video className="w-4 h-4" />
                      </button>
                    </span>
                  </div>
                ))}
              {users.length === 0 && (
                <p className="text-center text-white/35 text-xs py-8">No contacts yet — chat with someone first.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {showClearConfirm && (
        <div className="fixed inset-0 bg-black/65 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowClearConfirm(false)}>
          <div className="bg-[#0b1120] border border-white/10 rounded-[28px] p-6 w-full max-w-sm shadow-2xl animate-pop-in" onClick={(e) => e.stopPropagation()}>
            <div className="w-12 h-12 rounded-full bg-rose-500/10 border border-rose-400/20 flex items-center justify-center mx-auto mb-3">
              <Trash2 className="w-5 h-5 text-rose-300" />
            </div>
            <h3 className="text-white font-semibold text-center">Clear call log?</h3>
            <p className="text-white/50 text-sm text-center mt-1 leading-relaxed">This permanently deletes all call history. This cannot be undone.</p>
            <div className="flex gap-2 mt-6">
              <button onClick={() => setShowClearConfirm(false)} className="flex-1 py-3 rounded-full bg-white/[0.06] border border-white/10 text-white text-sm font-medium hover:bg-white/10 transition-colors">Cancel</button>
              <button onClick={clearCallLog} className="flex-1 py-3 rounded-full bg-rose-500 text-white text-sm font-semibold hover:bg-rose-600 transition-colors">Clear all</button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
