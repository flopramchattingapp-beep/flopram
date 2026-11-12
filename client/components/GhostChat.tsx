"use client";

import { useState, useEffect, useRef } from "react";
import {
  ArrowLeft,
  Ghost,
  Lock,
  Timer,
  EyeOff,
  UserX,
  Copy,
  Check,
  LogOut,
  Users,
  Send,
  ShieldCheck,
  Vault,
  ChevronRight,
} from "lucide-react";
import { ghostApi, requestErrorMessage } from "@/lib/api";
import DarkChambers from "./DarkChambers";

type Phase = "landing" | "entering" | "setup" | "active";

const FEATURES = [
  {
    Icon: UserX,
    title: "Temporary Alias",
    body: "You appear under a random alias — never your name or photo.",
  },
  {
    Icon: Lock,
    title: "Private Rooms",
    body: "Invite-only rooms protected by a short share code.",
  },
  {
    Icon: Timer,
    title: "Ephemeral Messages",
    body: "Rooms and messages fade away automatically with time.",
  },
  {
    Icon: EyeOff,
    title: "Reduced Identity Exposure",
    body: "No profile, no status, no read trails. Just the moment.",
  },
];

const DURATIONS = [
  { label: "30 min", minutes: 30 },
  { label: "1 hour", minutes: 60 },
  { label: "24 hours", minutes: 1440 },
];

function formatEndsIn(expiresAt: string | null, now: number) {
  if (!expiresAt) return "";
  const ms = new Date(expiresAt).getTime() - now;
  if (ms <= 0) return "ending…";
  const m = Math.floor(ms / 60000);
  if (m < 1) return "under a minute left";
  if (m < 60) return `${m}m left`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m left`;
  return `${Math.floor(h / 24)}d ${h % 24}h left`;
}

function GhostOrb({ size = "lg" }: { size?: "lg" | "sm" }) {
  const dims = size === "lg" ? "w-24 h-24" : "w-10 h-10";
  const icon = size === "lg" ? "w-11 h-11" : "w-5 h-5";
  return (
    <span className={`relative ${dims} flex-shrink-0`} aria-hidden>
      {/* soft atmospheric halo — calm, never neon */}
      <span className="absolute inset-0 -m-4 rounded-full bg-[radial-gradient(circle,rgba(139,92,246,0.28),transparent_70%)]" />
      <span className={`relative ${dims} rounded-full bg-gradient-to-b from-[#1c1440] to-[#0d0a24] border border-violet-400/25 flex items-center justify-center shadow-[0_16px_48px_-16px_rgba(124,78,255,0.45),inset_0_1px_0_rgba(255,255,255,0.08)]`}>
        <Ghost className={`${icon} text-violet-200`} strokeWidth={1.6} />
      </span>
    </span>
  );
}

export default function GhostChat({ initialRoomId, initialCode, initialView, onClose }: { initialRoomId?: string; initialCode?: string; initialView?: "ghost" | "chambers"; onClose: () => void }) {
  const [showChambers, setShowChambers] = useState(initialView === "chambers" && !(initialRoomId && initialCode));
  const [phase, setPhase] = useState<Phase>(initialRoomId && initialCode ? "entering" : "landing");
  const [enterTarget, setEnterTarget] = useState<"setup" | "active">(
    initialRoomId && initialCode ? "active" : "setup"
  );
  const [setupTab, setSetupTab] = useState<"create" | "join">("create");
  // True while a deep-link join is in flight — the entering veil waits for
  // it instead of racing the 950ms timer into an empty active shell.
  const [awaitingJoin, setAwaitingJoin] = useState(!!(initialRoomId && initialCode));

  const [roomId, setRoomId] = useState<string | null>(initialRoomId || null);
  const [code, setCode] = useState(initialCode || "");
  const [joinId, setJoinId] = useState("");
  const [roomName, setRoomName] = useState("");
  const [duration, setDuration] = useState(60);
  const [room, setRoom] = useState<{ id: string; name: string; expiresAt: string; participantCount?: number; revealed?: boolean } | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [identities, setIdentities] = useState<any[] | null>(null);
  const [myAlias, setMyAlias] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const endRef = useRef<HTMLDivElement>(null);

  const enterGhost = (target: "setup" | "active") => {
    setErr("");
    setEnterTarget(target);
    setPhase("entering");
  };

  // Deliberate, premium-feeling transition into the private environment.
  // Deep-link joins hold the veil until the network answers.
  useEffect(() => {
    if (phase !== "entering" || awaitingJoin) return;
    const t = setTimeout(() => setPhase(enterTarget), 950);
    return () => clearTimeout(t);
  }, [phase, enterTarget, awaitingJoin]);

  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(iv);
  }, []);

  const loadMessages = async (id: string) => {
    try {
      const d: any = await ghostApi.messages(id);
      setRoom(d.room);
      setMessages(d.messages || []);
      if (d.myAlias) setMyAlias(d.myAlias);
      if (d.room?.revealed) {
        setRevealed(true);
        if (d.identities) setIdentities(d.identities);
      }
      return true;
    } catch (e: any) {
      setErr(e.message || "This room is unavailable.");
      return false;
    }
  };

  const joinRoom = async (id: string, ghostCode: string) => {
    setBusy(true);
    setErr("");
    try {
      const d: any = await ghostApi.join(id.trim(), ghostCode.trim());
      if (d.myAlias) setMyAlias(d.myAlias);
      setRoomId(id.trim());
      setCode(ghostCode.trim());
      const ok = await loadMessages(id.trim());
      if (ok) {
        setEnterTarget("active");
        setPhase("active");
      } else {
        // Room answered but history failed — fall back to setup with error.
        setEnterTarget("setup");
        setPhase("setup");
      }
      return ok;
    } catch (e: any) {
      setErr(e.message || "Could not join this room. Check the details and try again.");
      // Land where the error is visible instead of an empty active shell.
      setEnterTarget("setup");
      setPhase("setup");
      return false;
    } finally {
      setBusy(false);
      setAwaitingJoin(false);
    }
  };

  // Deep-link entry: join the shared room, then land in the active environment.
  useEffect(() => {
    if (initialRoomId && initialCode) {
      joinRoom(initialRoomId, initialCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (phase !== "active" || !roomId) return;
    loadMessages(roomId);
    const iv = setInterval(() => loadMessages(roomId), 3000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, roomId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, phase]);

  const handleCreate = async () => {
    setBusy(true);
    setErr("");
    try {
      const d: any = await ghostApi.create(roomName.trim() || undefined, duration);
      const id = d.roomId as string;
      const token = (d.ghostToken || d.ghostCode || "") as string;
      if (d.myAlias) setMyAlias(d.myAlias);
      setRoomId(id);
      setCode(token);
      const ok = await loadMessages(id);
      if (ok) setPhase("active");
    } catch (e: any) {
      setErr(requestErrorMessage(e, "Could not create a room right now."));
    } finally {
      setBusy(false);
    }
  };

  const handleSend = async () => {
    if (!roomId || !text.trim() || sending) return;
    const body = text.trim();
    setText("");
    setSending(true);
    try {
      const m: any = await ghostApi.send(roomId, body);
      setMessages((prev) => [...prev, { ...m, mine: true, alias: m.alias || myAlias }]);
    } catch {
      setText(body);
      setErr("Message not sent. Try again.");
    } finally {
      setSending(false);
    }
  };

  const handleReveal = async () => {
    if (!roomId) return;
    if (!confirm("Reveal everyone's identity in this room? This cannot be undone.")) return;
    try {
      const d: any = await ghostApi.reveal(roomId);
      setRevealed(true);
      if (d.identities) setIdentities(d.identities);
      loadMessages(roomId);
    } catch (e: any) {
      setErr(e.message || "Could not reveal identities.");
    }
  };

  const handleCopyInvite = async () => {
    if (!roomId) return;
    try {
      await navigator.clipboard.writeText(`Room: ${roomId}\nCode: ${code}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErr("Copy not available — note the room ID and code above.");
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex flex-col min-h-0 flopram-ghost-bg flopram-noise relative overflow-hidden">
      {showChambers ? (
        <div className="relative flex-1 min-h-0 flex flex-col">
          <DarkChambers onClose={() => {
            if (initialView === "chambers") onClose();
            else setShowChambers(false);
          }} />
        </div>
      ) : (
      <>
      {/* soft purple atmosphere */}
      <div className="absolute inset-0 pointer-events-none" aria-hidden>
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-[420px] h-[280px] rounded-full bg-[radial-gradient(ellipse,rgba(139,92,246,0.14),transparent_70%)]" />
        <div className="absolute bottom-0 right-0 w-[300px] h-[220px] rounded-full bg-[radial-gradient(ellipse,rgba(124,78,255,0.08),transparent_70%)]" />
      </div>

      {/* ---------- LANDING: the Ghost Mode environment ---------- */}
      {phase === "landing" && (
        <div className="relative flex-1 min-h-0 overflow-y-auto animate-ghost-enter">
          <div className="px-5 pt-4 pb-8 max-w-md mx-auto">
            <div className="flex items-center">
              <button
                onClick={onClose}
                aria-label="Back"
                className="w-9 h-9 rounded-full bg-white/[0.05] border border-white/10 flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 active:scale-95 transition-all"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <span className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-violet-500/10 border border-violet-400/20 text-violet-200/90 text-[11px] font-medium tracking-wide">
                <ShieldCheck className="w-3.5 h-3.5" />
                Private space
              </span>
            </div>

            <div className="flex flex-col items-center text-center mt-8 animate-float">
              <GhostOrb />
            </div>
            <h1 className="text-center text-white font-bold tracking-[0.32em] text-lg mt-6">
              GHOST MODE
            </h1>
            <p className="text-center text-white/45 text-sm mt-2">
              Your identity. Your choice.
            </p>

            <div className="grid grid-cols-2 gap-2.5 mt-7">
              {FEATURES.map(({ Icon, title, body }, i) => (
                <div
                  key={title}
                  className="glass-ghost rounded-3xl p-4 text-left animate-ghost-enter"
                  style={{ animationDelay: `${i * 80}ms` }}
                >
                  <span className="w-9 h-9 rounded-2xl bg-violet-500/15 border border-violet-400/20 flex items-center justify-center">
                    <Icon className="w-[18px] h-[18px] text-violet-200" strokeWidth={1.8} />
                  </span>
                  <p className="text-white text-[13px] font-semibold mt-2.5 leading-tight">{title}</p>
                  <p className="text-white/40 text-[11px] leading-relaxed mt-1">{body}</p>
                </div>
              ))}
            </div>

            <button
              onClick={() => enterGhost("setup")}
              className="mt-7 w-full py-4 rounded-full bg-gradient-to-r from-violet-500 to-purple-600 text-white text-[15px] font-semibold tracking-wide hover:brightness-110 active:scale-[0.99] transition-all shadow-glow-violet-soft"
            >
              ENTER GHOST MODE
            </button>
            <button
              onClick={() => {
                setSetupTab("join");
                enterGhost("setup");
              }}
              className="mt-3 w-full py-2.5 text-violet-200/70 text-[13px] font-medium hover:text-violet-100 transition-colors"
            >
              Have an invite? Join a room
            </button>

            <button
              onClick={() => setShowChambers(true)}
              className="mt-4 w-full p-4 rounded-3xl border border-violet-400/20 bg-gradient-to-br from-violet-500/[0.1] to-indigo-600/[0.05] hover:border-violet-400/35 transition-all text-left flex items-center gap-3.5 active:scale-[0.99]"
            >
              <span className="w-11 h-11 rounded-2xl bg-gradient-to-b from-[#1c1440] to-[#0a0718] border border-violet-400/25 flex items-center justify-center flex-shrink-0">
                <Vault className="w-5 h-5 text-violet-200" strokeWidth={1.6} />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-white text-sm font-semibold tracking-[0.14em]">DARK CHAMBERS</span>
                <span className="block text-white/40 text-[11px] mt-0.5">Ultra-private conversations</span>
              </span>
              <ChevronRight className="w-4 h-4 text-violet-200/50 flex-shrink-0" />
            </button>

            <p className="text-center text-white/25 text-[11px] mt-6 leading-relaxed max-w-[280px] mx-auto">
              A calm, separate space in Flopram. Nothing here touches your profile or your chats.
            </p>
          </div>
        </div>
      )}

      {/* ---------- ENTERING: deliberate premium transition ---------- */}
      {phase === "entering" && (
        <div className="relative flex-1 flex flex-col items-center justify-center animate-veil px-6 text-center">
          <div className="animate-ghost-enter flex flex-col items-center">
            <GhostOrb />
            <p className="text-white/80 text-sm font-medium tracking-[0.22em] mt-6">
              ENTERING GHOST MODE
            </p>
            <div className="flex gap-1.5 mt-4" aria-hidden>
              <span className="w-1.5 h-1.5 rounded-full bg-violet-300/90 animate-bounce" />
              <span className="w-1.5 h-1.5 rounded-full bg-violet-300/90 animate-bounce [animation-delay:150ms]" />
              <span className="w-1.5 h-1.5 rounded-full bg-violet-300/90 animate-bounce [animation-delay:300ms]" />
            </div>
            <p className="text-white/30 text-xs mt-4">Preparing your private space…</p>
            {err && <p className="text-red-300/90 text-xs mt-4 max-w-[260px]">{err}</p>}
          </div>
        </div>
      )}

      {/* ---------- SETUP: create or join ---------- */}
      {phase === "setup" && (
        <div className="relative flex-1 min-h-0 overflow-y-auto animate-ghost-enter">
          <div className="px-5 pt-4 pb-8 max-w-md mx-auto">
            <div className="flex items-center">
              <button
                onClick={() => setPhase("landing")}
                aria-label="Back to Ghost Mode intro"
                className="w-9 h-9 rounded-full bg-white/[0.05] border border-white/10 flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 active:scale-95 transition-all"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <p className="ml-3 text-white/60 text-[11px] font-medium tracking-[0.24em]">GHOST MODE</p>
              <button
                onClick={onClose}
                className="ml-auto text-white/40 hover:text-white text-xs px-2 py-1"
              >
                Close
              </button>
            </div>

            <div className="flex gap-1 mt-6 p-1 rounded-full bg-white/[0.04] border border-white/[0.07]">
              {(["create", "join"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => { setSetupTab(t); setErr(""); }}
                  className={`flex-1 py-2.5 rounded-full text-[13px] font-medium capitalize transition-all ${
                    setupTab === t ? "bg-violet-500/25 border border-violet-400/25 text-white" : "text-white/40 hover:text-white/70 border border-transparent"
                  }`}
                >
                  {t === "create" ? "New room" : "Join"}
                </button>
              ))}
            </div>

            {setupTab === "create" ? (
              <div className="glass-ghost rounded-3xl p-5 mt-4">
                <p className="text-white text-[15px] font-semibold">Create a private room</p>
                <p className="text-white/40 text-xs mt-1 leading-relaxed">
                  Everyone joins under a temporary alias. The room fades away when time runs out.
                </p>
                <input
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="Room name (optional)"
                  maxLength={50}
                  className="mt-4 w-full px-4 py-3 rounded-2xl bg-white/[0.04] border border-white/10 text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-violet-400/50"
                />
                <p className="text-white/35 text-[11px] font-medium tracking-wide mt-4 mb-2">ROOM LASTS</p>
                <div className="flex gap-2">
                  {DURATIONS.map((d) => (
                    <button
                      key={d.minutes}
                      onClick={() => setDuration(d.minutes)}
                      className={`flex-1 py-2.5 rounded-2xl text-xs font-medium border transition-all active:scale-95 ${
                        duration === d.minutes
                          ? "bg-violet-500/25 border-violet-400/40 text-white"
                          : "bg-white/[0.03] border-white/[0.07] text-white/45 hover:text-white/75"
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
                <button
                  onClick={handleCreate}
                  disabled={busy}
                  className="mt-5 w-full py-3.5 rounded-full bg-gradient-to-r from-violet-500 to-purple-600 text-white text-sm font-semibold hover:brightness-110 active:scale-[0.99] transition-all disabled:opacity-50 shadow-glow-violet-soft"
                >
                  {busy ? "Creating…" : "Create private room"}
                </button>
              </div>
            ) : (
              <div className="glass-ghost rounded-3xl p-5 mt-4">
                <p className="text-white text-[15px] font-semibold">Join with an invite</p>
                <p className="text-white/40 text-xs mt-1 leading-relaxed">
                  Ask the host for the room ID and share code.
                </p>
                <input
                  value={joinId}
                  onChange={(e) => setJoinId(e.target.value)}
                  placeholder="Room ID"
                  className="mt-4 w-full px-4 py-3 rounded-2xl bg-white/[0.04] border border-white/10 text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-violet-400/50"
                />
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Share code"
                  className="mt-2 w-full px-4 py-3 rounded-2xl bg-white/[0.04] border border-white/10 text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-violet-400/50"
                />
                <button
                  onClick={() => joinId.trim() && code.trim() && joinRoom(joinId, code)}
                  disabled={busy || !joinId.trim() || !code.trim()}
                  className="mt-4 w-full py-3.5 rounded-full bg-gradient-to-r from-violet-500 to-purple-600 text-white text-sm font-semibold hover:brightness-110 active:scale-[0.99] transition-all disabled:opacity-40 shadow-glow-violet-soft"
                >
                  {busy ? "Joining…" : "Join room"}
                </button>
              </div>
            )}

            {err && <p className="text-red-300/90 text-xs mt-4 text-center">{err}</p>}
          </div>
        </div>
      )}

      {/* ---------- ACTIVE: the private environment (a genuine mode, not a recolor) ---------- */}
      {phase === "active" && (
        <div className="relative flex-1 min-h-0 flex flex-col animate-ghost-enter">
          {/* header */}
          <div className="flex items-center gap-3 px-4 pt-4 pb-3 border-b border-violet-300/[0.08]">
            <button
              onClick={onClose}
              aria-label="Leave Ghost Mode"
              title="Leave Ghost Mode"
              className="w-9 h-9 rounded-full bg-white/[0.05] border border-white/10 flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 active:scale-95 transition-all flex-shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
            <GhostOrb size="sm" />
            <div className="min-w-0 flex-1">
              <h2 className="text-white font-semibold text-[15px] leading-tight truncate">
                {room?.name || "Private Room"}
              </h2>
              {/* Ghost Mode status — always visible while active */}
              <span className="inline-flex items-center gap-1.5 mt-1 px-2.5 py-0.5 rounded-full bg-violet-500/15 border border-violet-400/25 text-violet-100 text-[10px] font-semibold tracking-[0.14em]">
                <span className="w-1.5 h-1.5 rounded-full bg-violet-300 animate-pulse" aria-hidden />
                GHOST MODE · ACTIVE
              </span>
            </div>
            <div className="text-right flex-shrink-0">
              <p className="text-violet-100/70 text-[11px] tabular-nums">
                {formatEndsIn(room?.expiresAt || null, now)}
              </p>
              {typeof room?.participantCount === "number" && (
                <p className="text-white/30 text-[11px] flex items-center justify-end gap-1 mt-0.5">
                  <Users className="w-3 h-3" /> {room.participantCount}
                </p>
              )}
            </div>
          </div>

          {/* identity strip — minimal identity by design */}
          <div className="px-4 py-2 flex items-center gap-2 border-b border-white/[0.04]">
            <EyeOff className="w-3.5 h-3.5 text-violet-200/50 flex-shrink-0" />
            <p className="text-white/40 text-[11px] truncate">
              You appear as <span className="text-violet-100 font-medium">{myAlias || "…"}</span>
              {revealed ? (
                <span className="text-amber-200/80"> · identities revealed</span>
              ) : (
                <span> · no names, no photos</span>
              )}
            </p>
            {!revealed && (
              <button
                onClick={handleReveal}
                className="ml-auto text-[11px] text-white/35 hover:text-violet-100 flex-shrink-0 px-1"
              >
                Reveal
              </button>
            )}
          </div>

          {/* messages */}
          <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4">
            {roomId && (
              <button
                onClick={handleCopyInvite}
                className="w-full mb-4 px-4 py-3 rounded-2xl bg-violet-500/[0.07] border border-dashed border-violet-300/20 text-violet-100/70 text-xs hover:bg-violet-500/[0.12] transition-colors flex items-center justify-center gap-2"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Invite copied" : "Share this room — tap to copy the invite"}
              </button>
            )}
            {messages.length === 0 ? (
              <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center">
                <Ghost className="w-8 h-8 text-violet-200/25" strokeWidth={1.5} />
                <p className="text-white/45 text-sm mt-3">Nothing here yet</p>
                <p className="text-white/25 text-xs mt-1 max-w-[240px] leading-relaxed">
                  Say hello as {myAlias || "your alias"} — it fades when the room ends.
                </p>
              </div>
            ) : (
              messages.map((m) => {
                const ident = identities?.find((i) => i.alias === m.alias);
                const label = revealed && ident ? `${m.alias} · ${ident.username}` : m.alias || "Alias";
                return (
                  <div key={m.id} className={`flex ${m.mine ? "justify-end" : "justify-start"} mb-2 animate-arrival-fade`}>
                    <div
                      className={`max-w-[80%] px-3.5 py-2.5 rounded-[18px] ${
                        m.mine
                          ? "bg-violet-500/[0.22] border border-violet-300/25 text-violet-50"
                          : "bg-white/[0.045] border border-white/[0.08] text-white/90 backdrop-blur-md"
                      }`}
                    >
                      <p className={`text-[10px] font-medium tracking-wide mb-0.5 ${m.mine ? "text-violet-100/70 text-right" : "text-violet-200/60"}`}>
                        {label}{m.mine ? " · you" : ""}
                      </p>
                      <p className="text-[14px] leading-[1.55] whitespace-pre-wrap break-words">{m.text}</p>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={endRef} />
          </div>

          {/* ghost composer */}
          <div className="px-4 pb-4 pt-1">
            <form
              onSubmit={(e) => { e.preventDefault(); handleSend(); }}
              className="rounded-full border border-violet-300/15 bg-[#0e0b26]/85 backdrop-blur-2xl shadow-[0_16px_40px_-20px_rgba(76,36,160,0.6),inset_0_1px_0_rgba(255,255,255,0.06)] p-1.5 pl-5 flex items-center gap-2"
            >
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={`Message as ${myAlias || "alias"}…`}
                maxLength={2000}
                className="flex-1 min-w-0 bg-transparent text-[14px] text-violet-50 placeholder:text-white/25 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!text.trim() || sending}
                aria-label="Send"
                className="w-10 h-10 rounded-full bg-gradient-to-br from-violet-500 to-purple-700 text-white flex items-center justify-center hover:brightness-110 active:scale-95 transition-all disabled:opacity-40 flex-shrink-0"
              >
                <Send className="w-[18px] h-[18px]" />
              </button>
            </form>
            <p className="text-center text-white/20 text-[10px] mt-2 tracking-wide">
              Messages disappear when the room ends
            </p>
          </div>
          {err && <p className="text-red-300/90 text-xs px-5 pb-3 text-center">{err}</p>}
        </div>
      )}
      </>
      )}
    </div>
  );
}
