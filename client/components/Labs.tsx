"use client";

import { useState, useEffect, useRef } from "react";
import { Trophy, Ghost, Hexagon, Satellite, Link2, Globe2, Flame, Gift, Check, X } from "lucide-react";
import {
  honeypotApi,
  integrityApi,
  insightsApi,
  localeApi,
  gamificationApi,
  requestErrorMessage,
} from "@/lib/api";
import GhostChat from "./GhostChat";

type LabsView = "menu" | "ghost" | "honeypot" | "insights" | "integrity" | "locale" | "game";

export default function Labs({ onBack }: { onBack: () => void }) {
  const [view, setView] = useState<LabsView>("menu");
  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <SettingsHeaderLike title="Labs" onBack={() => (view === "menu" ? onBack() : setView("menu"))} />
      {view === "menu" && <div className="flex-1 overflow-y-auto"><Menu onPick={setView} /></div>}
      {view === "ghost" && <div className="flex-1 min-h-0 flex flex-col overflow-hidden"><GhostChat onClose={() => setView("menu")} /></div>}
      {view === "honeypot" && <HoneypotPanel />}
      {view === "insights" && <InsightsPanel />}
      {view === "integrity" && <IntegrityPanel />}
      {view === "locale" && <LocalePanel />}
      {view === "game" && <GamificationPanel />}
    </div>
  );
}

function GamificationPanel() {
  const [me, setMe] = useState<any>(null);
  const [board, setBoard] = useState<any[]>([]);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const load = async () => {
    setError("");
    const [profile, leaderboard] = await Promise.allSettled([
      gamificationApi.me(),
      gamificationApi.leaderboard(),
    ]);
    if (profile.status === "fulfilled") setMe(profile.value);
    if (leaderboard.status === "fulfilled") setBoard(leaderboard.value.leaderboard || []);
    const failure = profile.status === "rejected" ? profile.reason :
      leaderboard.status === "rejected" ? leaderboard.reason : null;
    if (failure) setError(requestErrorMessage(failure, "Could not load rewards."));
  };
  useEffect(() => { void load(); }, []);
  return (
    <div className="p-4 space-y-3">
      {error && <LabFailure message={error} onRetry={() => void load()} />}
      {me && (
        <>
          <div className="p-4 rounded-2xl bg-gradient-to-br from-violet-600/20 to-indigo-600/10 border border-violet-500/20">
            <div className="flex items-center justify-between">
              <span className="text-white text-2xl font-bold">Lv {me.level}</span>
              <span className="text-amber-400 text-sm inline-flex items-center gap-1"><Flame className="w-4 h-4" /> {me.streak} day streak</span>
            </div>
            <div className="h-2.5 rounded-full bg-black/40 mt-3 overflow-hidden">
              <div className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all" style={{ width: `${Math.round((me.levelProgress || 0) * 100)}%` }} />
            </div>
            <p className="text-white/40 text-[11px] mt-1">{me.xp} XP · {me.xpToNextLevel} to next level</p>
          </div>
          <button onClick={async () => { try { const d: any = await gamificationApi.checkIn(); setMsg(d.alreadyCheckedIn ? "Already checked in today" : `+${d.xpGained} XP! Streak ${d.streak}`); await load(); } catch (error) { setMsg(requestErrorMessage(error, "Check-in failed.")); } }} disabled={me.checkedInToday}
            className={`w-full py-2.5 rounded-xl text-sm font-medium ${me.checkedInToday ? "bg-white/[0.06] text-white/30" : "bg-amber-500 hover:bg-amber-400 text-black"}`}>
            {me.checkedInToday ? <span className="inline-flex items-center gap-1.5 justify-center"><Check className="w-4 h-4" /> Checked in today</span> : <span className="inline-flex items-center gap-1.5 justify-center"><Gift className="w-4 h-4" /> Daily check-in</span>}
          </button>
        </>
      )}
      {msg && <p className="text-xs text-emerald-400">{msg}</p>}
      <div>
        <p className="text-white/50 text-xs uppercase tracking-wider mb-2">Leaderboard</p>
        {board.map((u) => (
          <div key={u.id} className={`flex items-center justify-between py-1.5 px-2 rounded-lg text-sm ${u.isMe ? "bg-violet-600/20" : ""}`}>
            <span className="text-white/70">#{u.rank} @{u.username}</span>
            <span className="text-white/40 text-xs">Lv {u.level} · {u.xp} XP{u.streak > 1 ? <span className="inline-flex items-center gap-0.5"> · <Flame className="w-3 h-3 text-amber-400" />{u.streak}</span> : ""}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const SettingsHeaderLike = ({ title, onBack }: { title: string; onBack: () => void }) => (
  <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-800/50 sticky top-0 bg-[#0b0b0f] z-10">
    <button onClick={onBack} className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/60 hover:text-white">←</button>
    <h2 className="text-white font-medium text-sm">{title}</h2>
  </div>
);

const Menu = ({ onPick }: { onPick: (v: LabsView) => void }) => {
  const items: [LabsView, string, typeof Trophy, string][] = [
    ["game", "Rewards", Trophy, "XP, levels, streaks & leaderboard"],
    ["ghost", "Ghost Mode", Ghost, "Temporary anonymous rooms with identity reveal"],
    ["honeypot", "Honeypot CTF", Hexagon, "Safe security challenges & leaderboard"],
    ["insights", "My Insights", Satellite, "Engagement, churn risk & personality"],
    ["integrity", "Integrity Chain", Link2, "Tamper-evident message sealing"],
    ["locale", "Hyper-Locale", Globe2, "Cultural greeting, timezone & currency"],
  ];
  return (
    <div className="p-3 space-y-2">
      {items.map(([v, t, Icon, d]) => (
        <button key={v} onClick={() => onPick(v)} className="w-full text-left p-4 rounded-2xl bg-white/[0.04] border border-white/[0.06] hover:bg-white/[0.07] transition-colors flex items-center gap-3">
          <span className="w-9 h-9 rounded-2xl bg-white/[0.06] border border-white/10 flex items-center justify-center flex-shrink-0">
            <Icon className="w-4 h-4 text-white/70" />
          </span>
          <span className="min-w-0">
            <span className="block text-white text-sm font-medium">{t}</span>
            <span className="block text-white/40 text-xs mt-0.5">{d}</span>
          </span>
        </button>
      ))}
    </div>
  );
};

function HoneypotPanel() {
  const [session, setSession] = useState<any>(null);
  const [challenges, setChallenges] = useState<any[]>([]);
  const [flags, setFlags] = useState<any[]>([]);
  const [board, setBoard] = useState<any[]>([]);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    honeypotApi.leaderboard()
      .then((d: any) => setBoard(d.leaderboard || []))
      .catch((error) => setMsg(requestErrorMessage(error, "Could not load the leaderboard.")));
  }, []);

  return (
    <div className="p-4 space-y-4">
      {!session ? (
        <>
          <div className="flex gap-2">
            {["easy", "medium", "hard"].map((lv) => (
              <button key={lv} onClick={async () => { try { const d: any = await honeypotApi.start(lv); setSession(d); setChallenges(d.challenges); } catch (error) { setMsg(requestErrorMessage(error, "Could not start the challenge.")); } }} className={`flex-1 py-2.5 rounded-xl text-sm font-medium capitalize ${lv === "easy" ? "bg-emerald-600" : lv === "medium" ? "bg-amber-600" : "bg-red-600"} text-white`}>{lv}</button>
            ))}
          </div>
          <p className="text-white/30 text-xs">100% sandbox — payloads are pattern-checked, nothing touches real systems.</p>
        </>
      ) : (
        <>
          <div className="flex items-center justify-between text-xs text-white/50"><span>Honeypot {session.honeypotId.slice(0, 8)}</span><span>{flags.length}/{challenges.length} flags</span></div>
          {challenges.map((c) => {
            const done = flags.some((f) => f.vulnerabilityId === c.id);
            return (
              <div key={c.id} className="p-3 rounded-2xl bg-white/[0.04] border border-white/[0.06]">
              <div className="flex items-center justify-between"><p className="text-white text-sm font-medium">{c.name} <span className="text-amber-400 text-xs">+{c.points}</span></p>{done ? <span className="inline-flex items-center gap-1 text-emerald-400 text-xs"><Check className="w-3.5 h-3.5" /> Captured</span> : <button onClick={() => { const payload = window.prompt(`Payload for ${c.name}:`); if (payload) honeypotApi.flag(session.honeypotId, c.id, payload).then((d: any) => { setMsg(d.message); if (d.success) setFlags((p) => [...p, d.flag]); }).catch((error) => setMsg(requestErrorMessage(error, "Could not submit the challenge."))); }} className="px-3 py-1 rounded-full bg-blue-500/15 border border-blue-500/20 text-blue-400 text-xs">Attempt</button>}</div>
                <p className="text-white/40 text-xs mt-1">{c.description}</p>
                <details className="mt-1"><summary className="text-white/30 text-[11px] cursor-pointer">Hints</summary><ul className="list-disc list-inside text-white/40 text-[11px]">{c.hints.map((h: string, i: number) => <li key={i}>{h}</li>)}</ul></details>
              </div>
            );
          })}
        </>
      )}
      {msg && <p className="text-xs text-white/60">{msg}</p>}
      {board.length > 0 && (
        <div>
          <p className="text-white/50 text-xs uppercase tracking-wide mb-1">Leaderboard</p>
          {board.map((b, i) => <div key={b.username} className="flex justify-between text-xs text-white/60 py-1 border-b border-white/[0.05]"><span>{i + 1}. @{b.username}</span><span>{b.points} pts · {b.flags} flags</span></div>)}
        </div>
      )}
    </div>
  );
}

function InsightsPanel() {
  const [data, setData] = useState<any>(null);
  const [dnd, setDnd] = useState(0);
  const [error, setError] = useState("");
  const load = () => {
    setError("");
    insightsApi.me().then(setData).catch((failure) =>
      setError(requestErrorMessage(failure, "Could not load your insights.")),
    );
  };
  useEffect(load, []);
  if (!data) return error
    ? <div className="p-4"><LabFailure message={error} onRetry={load} /></div>
    : <div className="p-6 text-white/40 text-sm animate-pulse">Crunching your last 30 days…</div>;
  return (
    <div className="p-4 space-y-3">
      <div className="grid grid-cols-2 gap-2">
        {[["Messages", data.totals.messages], ["Active days", `${data.totals.activeDays}/30`], ["Avg response", `${data.pattern.avgResponseSeconds}s`], ["Peak hour", data.pattern.peakHour], ["Emoji use", `${Math.round(data.pattern.emojiUsage * 100)}%`], ["Engagement", `${Math.round(data.pattern.engagementScore * 100)}%`]].map(([k, v]) => (
          <div key={k as string} className="p-3 rounded-2xl bg-white/[0.04] border border-white/[0.06]"><p className="text-white/40 text-[11px]">{k}</p><p className="text-white text-sm font-semibold">{v}</p></div>
        ))}
      </div>
      <div className="p-3 rounded-2xl bg-white/[0.04] border border-white/[0.06]">
        <p className="text-white/40 text-[11px]">Churn risk</p>
        <div className="h-2 rounded-full bg-white/10 mt-1"><div className="h-2 rounded-full bg-gradient-to-r from-emerald-500 to-amber-500" style={{ width: `${data.metrics.churnProbability * 100}%` }} /></div>
        <p className="text-white text-sm mt-1">Personality: {data.metrics.personalityType}</p>
      </div>
      {data.recommendations.map((r: string, i: number) => <p key={i} className="text-white/50 text-xs">💡 {r}</p>)}
      <div className="p-3 rounded-2xl bg-white/[0.04] border border-white/[0.06] flex items-center justify-between">
        <div><p className="text-white text-sm">Do Not Disturb</p><p className="text-white/40 text-xs">Urgent messages still break through</p></div>
        <div className="flex gap-1">{[0, 30, 60, 120].map((m) => <button key={m} onClick={() => { insightsApi.setDnd(m).then(() => setDnd(m)).catch((failure) => setError(requestErrorMessage(failure, "Could not update Do Not Disturb."))); }} className={`px-2.5 py-1 rounded-lg text-xs ${dnd === m ? "bg-emerald-600 text-white" : "bg-white/[0.06] text-white/50"}`}>{m === 0 ? "Off" : `${m}m`}</button>)}</div>
      </div>
      {error && <p role="alert" className="text-rose-300 text-xs">{error}</p>}
    </div>
  );
}

function IntegrityPanel() {
  const [text, setText] = useState("");
  const [receipt, setReceipt] = useState<any>(null);
  const [chain, setChain] = useState<any>(null);
  const [error, setError] = useState("");
  const load = () => {
    setError("");
    integrityApi.chain().then(setChain).catch((failure) =>
      setError(requestErrorMessage(failure, "Could not load the integrity chain.")),
    );
  };
  useEffect(load, []);
  return (
    <div className="p-4 space-y-3">
      {error && <LabFailure message={error} onRetry={load} />}
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="Text to seal immutably…" className="w-full px-3 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white placeholder:text-white/30 focus:outline-none resize-none" />
      <button disabled={!text.trim()} onClick={async () => { try { setReceipt(await integrityApi.seal({ message: text })); setText(""); load(); } catch (failure) { setError(requestErrorMessage(failure, "Could not seal this message.")); } }} className="w-full py-2.5 rounded-xl bg-cyan-700 hover:bg-cyan-600 disabled:opacity-40 text-white text-sm font-medium">🔗 Seal on chain</button>
      {receipt && (
        <div className="p-3 rounded-2xl bg-white/[0.04] border border-white/[0.06] text-xs space-y-1">
          <p className="text-emerald-400 font-medium inline-flex items-center gap-1"><Check className="w-3.5 h-3.5" /> Sealed at #{receipt.index}</p>
          <p className="text-white/50 break-all">hash: {receipt.hash}</p>
          <p className="text-white/40">{receipt.txRef} · {new Date(receipt.sealedAt).toLocaleString()}</p>
        </div>
      )}
      {chain && <div className="p-3 rounded-2xl bg-white/[0.04] border border-white/[0.06]"><p className="text-white/40 text-[11px]">Chain length {chain.length} — {chain.chainValid ? <span className="inline-flex items-center gap-1 text-emerald-400">integrity verified <Check className="w-3 h-3" /></span> : <span className="inline-flex items-center gap-1 text-red-400">TAMPERED <X className="w-3 h-3" /></span>}</p></div>}
    </div>
  );
}

function LocalePanel() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const load = () => {
    setError("");
    localeApi.detect().then(setData).catch((failure) =>
      setError(requestErrorMessage(failure, "Could not detect your locale.")),
    );
  };
  useEffect(load, []);
  if (!data) return error
    ? <div className="p-4"><LabFailure message={error} onRetry={load} /></div>
    : <div className="p-6 text-white/40 text-sm animate-pulse">Detecting…</div>;
  return (
    <div className="p-4">
      <div className="p-4 rounded-2xl border-2" style={{ borderColor: data.culture.color }}>
        <div className="flex items-center gap-3">
          <span className="text-3xl">{data.culture.emoji}</span>
          <div><p className="text-white font-semibold text-lg">{data.culture.greeting}</p><p className="text-white/40 text-xs">{data.country || "Unknown"}{data.city ? ` · ${data.city}` : ""}</p></div>
          <span className="ml-auto text-white/40 text-xs">{data.localTime}</span>
        </div>
        <div className="grid grid-cols-2 gap-2 mt-3 text-xs">
          <div className="p-2 rounded-xl bg-white/[0.05]"><p className="text-white/40">Currency</p><p className="text-white">{data.culture.currency}</p></div>
          <div className="p-2 rounded-xl bg-white/[0.05]"><p className="text-white/40">Timezone</p><p className="text-white">{data.timezone}</p></div>
        </div>
      </div>
    </div>
  );
}

function LabFailure({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-xl bg-rose-500/10 border border-rose-400/20 p-3 text-rose-200 text-xs flex items-center justify-between gap-3">
      <span>{message}</span>
      <button type="button" onClick={onRetry} className="font-semibold underline underline-offset-2 flex-shrink-0">
        Retry
      </button>
    </div>
  );
}
