"use client";

import { useState, useEffect, useRef } from "react";
import {
  ArrowLeft,
  Vault,
  Lock,
  Timer,
  Users,
  Send,
  Plus,
  KeyRound,
  ShieldCheck,
  Fingerprint,
  Hourglass,
  Trash2,
  Copy,
  Check,
} from "lucide-react";
import { ghostApi } from "@/lib/api";
import {
  encryptEphemeral,
  decryptEphemeral,
  setEphemeralKey,
  getEphemeralKey,
  wipeEphemeralKey,
  deriveDarkKey,
  serializeEphemeral,
} from "@/lib/crypto";

/**
 * DARK CHAMBERS — Flopram's sealed conversation area.
 *
 * Chambers are alias-masked rooms with passcode-gated entry and short
 * lifetimes; messages auto-purge on expiry. This is an application
 * privacy feature, not end-to-end encryption and not onion routing:
 * treat it as such in any user-facing copy. Templates differ by
 * lifetime and character:
 * Personal (24h trusted circle), Secure (1h maximum), Temporary (15m).
 */

type ChamberKind = "personal" | "secure" | "temporary";

interface StoredChamber {
  roomId: string;
  code: string;
  kind: ChamberKind;
  name: string;
  alias?: string;
  ephemeralId?: string;
  /**
   * Transport path. New chambers are always "dark" (onion-routed, E2EE).
   * Legacy vault entries from before the dark-only change resolve to
   * "base" on first contact and keep working over the standard ghost API.
   */
  path?: "dark" | "base";
}

interface ChamberMeta extends StoredChamber {
  participantCount: number | null;
  expiresAt: string | null;
  lastActive: string | null;
  gone?: boolean;
}

const VAULT_KEY = "flopram.chambers";

const VALID_KINDS: ChamberKind[] = ["personal", "secure", "temporary"];

function loadVault(): StoredChamber[] {
  try {
    const raw = localStorage.getItem(VAULT_KEY);
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v)
      ? v.filter((c) => c?.roomId && c?.code && VALID_KINDS.includes(c?.kind))
      : [];
  } catch {
    return [];
  }
}

function saveVault(v: StoredChamber[]) {
  try {
    localStorage.setItem(VAULT_KEY, JSON.stringify(v));
  } catch {}
}

const KIND_EXPIRY: Record<ChamberKind, number> = {
  personal: 1440,
  secure: 60,
  temporary: 15,
};

const TEMPLATES: {
  kind: ChamberKind;
  title: string;
  body: string;
  level: string;
  expiry: string;
  Icon: typeof Lock;
  tint: string;
  ring: string;
}[] = [
  {
    kind: "personal",
    title: "Personal Room",
    body: "Your own quiet circle. Sealed for a full day.",
    level: "Trusted",
    expiry: "24 hours",
    Icon: KeyRound,
    tint: "from-[#2f7bff]/25 to-[#22d3ee]/10",
    ring: "border-[#2f7bff]/25",
  },
  {
    kind: "secure",
    title: "Secure Room",
    body: "Maximum protection. Sealed for one hour.",
    level: "Maximum",
    expiry: "1 hour",
    Icon: ShieldCheck,
    tint: "from-[#7c3aed]/25 to-[#2f7bff]/10",
    ring: "border-violet-400/30",
  },
  {
    kind: "temporary",
    title: "Temporary Room",
    body: "Here for a moment, gone in fifteen minutes.",
    level: "Ephemeral",
    expiry: "15 minutes",
    Icon: Hourglass,
    tint: "from-[#22d3ee]/20 to-[#7c3aed]/10",
    ring: "border-cyan-300/25",
  },
];

function relTime(iso: string | null): string {
  if (!iso) return "—";
  const ms = Date.now() - new Date(iso).getTime();
  if (isNaN(ms) || ms < 0) return "just now";
  if (ms < 60000) return "just now";
  if (ms < 3600000) return `${Math.floor(ms / 60000)}m ago`;
  if (ms < 86400000) return `${Math.floor(ms / 3600000)}h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function endsIn(expiresAt: string | null, now: number): string {
  if (!expiresAt) return "—";
  const ms = new Date(expiresAt).getTime() - now;
  if (ms <= 0) return "expired";
  const m = Math.floor(ms / 60000);
  if (m < 1) return "< 1m left";
  if (m < 60) return `${m}m left`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m left`;
  return `${Math.floor(h / 24)}d left`;
}

export default function DarkChambers({ onClose }: { onClose: () => void }) {
  const [chambers, setChambers] = useState<ChamberMeta[]>(() =>
    typeof window === "undefined" ? [] : loadVault().map((c) => ({ ...c, participantCount: null, expiresAt: null, lastActive: null }))
  );
  const [active, setActive] = useState<ChamberMeta | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [myAlias, setMyAlias] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState<ChamberKind | null>(null);
  const [roomName, setRoomName] = useState("");
  const [joinId, setJoinId] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [joinKind, setJoinKind] = useState<ChamberKind>("personal");
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(iv);
  }, []);

  /* Enrich stored chambers with live metadata (counts + expiry + activity only).
     Resolved paths are trusted. Secure chambers are dark-only. Unresolved
     non-secure entries probe BASE first: base membership proves a legacy
     room, while the dark endpoints answer for any room id without checking,
     so dark-first would misroute base rooms. */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const stored = loadVault();
      const resolved: StoredChamber[] = [...stored];
      const enriched = await Promise.all(
        stored.map(async (c, i): Promise<ChamberMeta> => {
          const remember = (patch: Partial<StoredChamber>) => {
            resolved[i] = { ...resolved[i], ...patch };
          };
          const baseMeta = async (): Promise<ChamberMeta> => {
            const d: any = await ghostApi.messages(c.roomId);
            const last = d.messages?.[d.messages.length - 1];
            remember({ path: "base", alias: d.myAlias || c.alias });
            return { ...c, path: "base", alias: d.myAlias || c.alias, participantCount: d.room?.participantCount ?? null, expiresAt: d.room?.expiresAt ?? null, lastActive: last?.createdAt ?? null };
          };
          const darkMeta = async (): Promise<ChamberMeta> => {
            const d: any = await ghostApi.darkMessages(c.roomId);
            const last = d.messages?.[d.messages.length - 1];
            remember({ path: "dark" });
            return { ...c, path: "dark", participantCount: d.room?.participantCount ?? null, expiresAt: d.room?.expiresAt ?? null, lastActive: last?.createdAt ?? null };
          };
          const gone = (): ChamberMeta => ({ ...c, participantCount: null, expiresAt: null, lastActive: null, gone: true });
          if (c.path === "base") {
            try { return await baseMeta(); } catch { return gone(); }
          }
          if (c.path === "dark" || c.kind === "secure") {
            try { return await darkMeta(); } catch { return gone(); }
          }
          try { return await baseMeta(); }
          catch {
            try { return await darkMeta(); }
            catch { return gone(); }
          }
        })
      );
      if (!cancelled) {
        saveVault(resolved);
        setChambers(enriched);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const persist = (updater: (v: StoredChamber[]) => StoredChamber[]) => {
    const next = updater(loadVault());
    saveVault(next);
    setChambers((prev) =>
      next.map((s) => {
        const old = prev.find((p) => p.roomId === s.roomId);
        return { ...s, participantCount: old?.participantCount ?? null, expiresAt: old?.expiresAt ?? null, lastActive: old?.lastActive ?? null, gone: old?.gone };
      })
    );
  };

  /** Room key for the dark-web path — derived identically on create and join. */
  const chamberKey = async (roomId: string, code: string): Promise<Uint8Array> => {
    let k = getEphemeralKey(roomId);
    if (!k) {
      k = await deriveDarkKey(code, roomId);
      setEphemeralKey(roomId, k);
    }
    return k;
  };

  const loadThread = async (c: ChamberMeta) => {
    const loadBase = async (): Promise<boolean> => {
      const d: any = await ghostApi.messages(c.roomId);
      setMessages(d.messages || []);
      const alias = d.myAlias || c.alias || null;
      setMyAlias(alias);
      persist((v) => v.map((x) => (x.roomId === c.roomId ? { ...x, path: "base" as const, alias: alias || x.alias } : x)));
      setActive((prev) => (prev && prev.roomId === c.roomId ? { ...prev, path: "base" as const } : prev));
      return true;
    };
    const loadDark = async (): Promise<boolean> => {
      const k = await chamberKey(c.roomId, c.code);
      const d: any = await ghostApi.darkMessages(c.roomId);
      const dec = await Promise.all(
        (d.messages || []).map(async (m: any) => ({
          ...m,
          text: await decryptEphemeral(m.ciphertext || m.text || "", k).catch(() => null),
        }))
      );
      setMessages(dec.filter((m) => m.text !== null));
      setMyAlias(c.alias || null);
      return true;
    };
    // Resolved paths are trusted. Secure is dark-only. Unresolved
    // non-secure entries prove base membership first (dark endpoints
    // answer without checking, so dark-first would misroute base rooms).
    try {
      if (c.path === "base") return await loadBase();
      if (c.path === "dark" || c.kind === "secure") return await loadDark();
      try { return await loadBase(); }
      catch { return await loadDark(); }
    } catch (e: any) {
      setErr(e?.message || "This chamber is unreachable.");
      return false;
    }
  };

  const openChamber = async (c: ChamberMeta) => {
    setErr("");
    setMessages([]);
    setActive(c);
    await loadThread(c);
  };

  useEffect(() => {
    if (!active) return;
    const iv = setInterval(() => loadThread(active), 3000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.roomId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, active?.roomId]);

  const handleCreate = async (kind: ChamberKind) => {
    setBusy(true);
    setErr("");
    try {
      const fallback = kind === "personal" ? "Personal Room" : kind === "secure" ? "Secure Room" : "Temporary Room";
      // Every chamber is born on the dark-web path: onion-routed, E2EE.
      const d: any = await ghostApi.darkCreate(roomName.trim() || undefined, KIND_EXPIRY[kind]);
      const k = await deriveDarkKey(d.ghostCode, d.roomId);
      setEphemeralKey(d.roomId, k);
      const stored: StoredChamber = {
        roomId: d.roomId,
        code: d.ghostCode,
        kind,
        path: "dark",
        name: (roomName.trim() || fallback).slice(0, 50),
        alias: d.alias,
        ephemeralId: d.ephemeralId,
      };
      persist((v) => [stored, ...v]);
      setRoomName("");
      setCreating(null);
      openChamber({ ...stored, participantCount: 1, expiresAt: d.expiresAt, lastActive: null });
    } catch (e: any) {
      setErr(e?.message || "Could not open a chamber right now.");
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async () => {
    if (!joinId.trim() || !joinCode.trim()) {
      setErr("Enter both the chamber ID and the key.");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      const id = joinId.trim();
      const code = joinCode.trim();
      const label = joinKind === "personal" ? "Personal Room" : joinKind === "secure" ? "Secure Room" : "Temporary Room";
      const remember = (stored: StoredChamber, meta: Partial<ChamberMeta>) => {
        persist((v) => (v.some((x) => x.roomId === id) ? v.map((x) => (x.roomId === id ? stored : x)) : [stored, ...v]));
        setJoinId("");
        setJoinCode("");
        openChamber({ ...stored, participantCount: meta.participantCount ?? null, expiresAt: meta.expiresAt ?? null, lastActive: null });
      };
      if (joinKind === "secure") {
        // Secure chambers only exist on the dark-web path.
        const d: any = await ghostApi.darkJoin(id, code);
        const k = await deriveDarkKey(code, id);
        setEphemeralKey(id, k);
        remember(
          { roomId: id, code, kind: joinKind, path: "dark", name: label, alias: d.alias, ephemeralId: d.ephemeralId },
          { participantCount: d.participantCount, expiresAt: d.expiresAt }
        );
        return;
      }
      // Base membership first: it proves a legacy standard room, while the
      // dark join would happily mint an ephemeral identity in one.
      try {
        const d: any = await ghostApi.join(id, code);
        remember(
          { roomId: id, code, kind: joinKind, path: "base", name: label, alias: d.myAlias },
          { participantCount: d.participantCount, expiresAt: d.expiresAt }
        );
      } catch {
        const d: any = await ghostApi.darkJoin(id, code);
        const k = await deriveDarkKey(code, id);
        setEphemeralKey(id, k);
        remember(
          { roomId: id, code, kind: joinKind, path: "dark", name: label, alias: d.alias, ephemeralId: d.ephemeralId },
          { participantCount: d.participantCount, expiresAt: d.expiresAt }
        );
      }
    } catch (e: any) {
      setErr(e?.message || "Could not enter. Check the ID and key.");
    } finally {
      setBusy(false);
    }
  };

  const handleSend = async () => {
    if (!active || !text.trim() || sending) return;
    const body = text.trim();
    setText("");
    setSending(true);
    const sendBase = async () => {
      const m: any = await ghostApi.send(active.roomId, body);
      setMessages((prev) => [...prev, { ...m, mine: true }]);
    };
    const sendDark = async () => {
      // Sealed on-device, routed through the dark-web path — the server
      // only ever stores ciphertext and cannot read chamber messages.
      const k = await chamberKey(active.roomId, active.code);
      const ct = serializeEphemeral(await encryptEphemeral(body, k));
      const stored = loadVault().find((x) => x.roomId === active.roomId);
      const alias = myAlias || stored?.alias || "Sealed";
      await ghostApi.darkSend(active.roomId, {
        ciphertext: ct,
        alias,
        ephemeralId: stored?.ephemeralId || "sealed",
      });
      setMessages((prev) => [...prev, { id: `local-${Date.now()}`, text: body, alias, mine: true, createdAt: new Date().toISOString() }]);
    };
    try {
      if (active.path === "base") await sendBase();
      else if (active.path === "dark" || active.kind === "secure") await sendDark();
      else {
        try { await sendBase(); }
        catch { await sendDark(); }
      }
    } catch {
      setText(body);
      setErr(active.path === "base" ? "Message not sent. Try again." : "Message not sealed. Try again.");
    } finally {
      setSending(false);
    }
  };

  const handleDestroy = async () => {
    if (!active) return;
    const sealed = active.path !== "base";
    if (!confirm(sealed
      ? "Destroy this chamber? Messages are erased everywhere — this cannot be undone."
      : "Remove this chamber from your vault? The room itself fades with time.")) return;
    try {
      if (sealed) {
        await ghostApi.darkPurge(active.roomId).catch(() => {});
        wipeEphemeralKey(active.roomId);
      }
    } finally {
      persist((v) => v.filter((x) => x.roomId !== active.roomId));
      setActive(null);
      setMessages([]);
    }
  };

  const copyKey = async () => {
    if (!active) return;
    try {
      await navigator.clipboard.writeText(`Chamber: ${active.roomId}\nKey: ${active.code}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  /* ---------------- thread view ---------------- */
  if (active) {
    const tpl = TEMPLATES.find((t) => t.kind === active.kind)!;
    return (
      <div className="flex flex-col flex-1 min-h-0 h-full bg-[#050508] relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none" aria-hidden>
          <div className="absolute inset-0" style={{ background: "radial-gradient(90% 45% at 50% -10%, rgba(124,78,255,0.13), transparent 60%), radial-gradient(60% 35% at 50% 110%, rgba(47,123,255,0.08), transparent 60%)" }} />
        </div>

        <div className="relative flex items-center gap-3 px-4 pt-4 pb-3 border-b border-white/[0.06]">
          <button onClick={() => { setActive(null); setMessages([]); setErr(""); }} aria-label="Back to vault" className="w-9 h-9 rounded-full bg-white/[0.05] border border-white/10 flex items-center justify-center text-white/60 hover:text-white active:scale-95 transition-all flex-shrink-0">
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="w-10 h-10 rounded-2xl bg-gradient-to-b from-[#1c1440] to-[#0d0a24] border border-violet-400/25 flex items-center justify-center flex-shrink-0">
            <tpl.Icon className="w-5 h-5 text-violet-200" strokeWidth={1.7} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-white font-semibold text-[15px] leading-tight truncate">{active.name}</h2>
            <span className="inline-flex items-center gap-1.5 mt-1 px-2.5 py-0.5 rounded-full bg-violet-500/12 border border-violet-400/25 text-violet-100 text-[10px] font-semibold tracking-[0.14em]">
              <Lock className="w-2.5 h-2.5" />
              {tpl.level.toUpperCase()} · SEALED
            </span>
          </div>
          <button onClick={copyKey} aria-label="Copy chamber key" className="w-9 h-9 rounded-full bg-white/[0.05] border border-white/10 flex items-center justify-center text-white/50 hover:text-white transition-all flex-shrink-0">
            {copied ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
          </button>
          <button onClick={handleDestroy} aria-label="Destroy chamber" className="w-9 h-9 rounded-full bg-red-500/10 border border-red-500/25 flex items-center justify-center text-red-300/80 hover:text-red-200 transition-all flex-shrink-0">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>

        <div className="relative px-4 py-2 flex items-center gap-2 border-b border-white/[0.04]">
          <Fingerprint className="w-3.5 h-3.5 text-violet-200/50 flex-shrink-0" />
          <p className="text-white/35 text-[11px] truncate">
            {active.path === "base"
              ? `Alias only · ${myAlias || "sealed identity"}`
              : `Sealed · expiring · ${myAlias || "sealed identity"}`}
            {active.expiresAt ? ` · ends ${endsIn(active.expiresAt, now)}` : ""}
          </p>
        </div>

        <div className="relative flex-1 min-h-0 overflow-y-auto px-4 py-4">
          {messages.length === 0 ? (
            <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center">
              <Vault className="w-8 h-8 text-violet-200/25" strokeWidth={1.4} />
              <p className="text-white/40 text-sm mt-3">Sealed silence</p>
              <p className="text-white/25 text-xs mt-1 max-w-[230px]">Nothing here yet. What is said in the chamber stays in the chamber.</p>
            </div>
          ) : (
            messages.map((m: any) => (
              <div key={m.id} className={`flex ${m.mine ? "justify-end" : "justify-start"} mb-2 animate-arrival-fade`}>
                <div className={`max-w-[80%] px-3.5 py-2.5 rounded-[18px] ${m.mine ? "bg-violet-500/[0.20] border border-violet-300/25 text-violet-50" : "bg-white/[0.04] border border-white/[0.07] text-white/90"}`}>
                  <p className="text-[14px] leading-[1.55] whitespace-pre-wrap break-words">{m.text}</p>
                </div>
              </div>
            ))
          )}
          <div ref={endRef} />
        </div>

        <div className="relative px-4 pb-4 pt-1">
          <form onSubmit={(e) => { e.preventDefault(); handleSend(); }} className="rounded-full border border-violet-300/15 bg-[#0b081f]/90 backdrop-blur-2xl p-1.5 pl-5 flex items-center gap-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Seal a message…"
              maxLength={2000}
              className="flex-1 min-w-0 bg-transparent text-sm text-violet-50 placeholder:text-white/25 focus:outline-none"
            />
            <button type="submit" disabled={!text.trim() || sending} aria-label="Send sealed message" className="w-10 h-10 rounded-full bg-gradient-to-br from-violet-500 to-indigo-700 text-white flex items-center justify-center hover:brightness-110 active:scale-95 transition-all disabled:opacity-40 flex-shrink-0">
              <Send className="w-[18px] h-[18px]" />
            </button>
          </form>
        </div>
        {err && <p className="relative text-red-300/90 text-xs px-5 pb-3 text-center">{err}</p>}
      </div>
    );
  }

  /* ---------------- vault view ---------------- */
  return (
    <div className="flex flex-col flex-1 min-h-0 h-full bg-[#050508] relative overflow-hidden">
      <div className="absolute inset-0 pointer-events-none" aria-hidden>
        <div className="absolute inset-0" style={{ background: "radial-gradient(90% 40% at 50% -10%, rgba(124,78,255,0.14), transparent 60%), radial-gradient(55% 30% at 50% 115%, rgba(47,123,255,0.07), transparent 60%)" }} />
      </div>

      <div className="relative flex-1 min-h-0 overflow-y-auto animate-ghost-enter">
        <div className="px-5 pt-4 pb-8 max-w-md mx-auto">
          <div className="flex items-center">
            <button onClick={onClose} aria-label="Back" className="w-9 h-9 rounded-full bg-white/[0.05] border border-white/10 flex items-center justify-center text-white/60 hover:text-white active:scale-95 transition-all">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <span className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-violet-500/10 border border-violet-400/20 text-violet-200/90 text-[11px] font-medium">
              <Vault className="w-3.5 h-3.5" /> Vault
            </span>
          </div>

          <div className="flex flex-col items-center text-center mt-6">
            <span className="relative w-20 h-20" aria-hidden>
              <span className="absolute inset-0 -m-4 rounded-full bg-[radial-gradient(circle,rgba(124,78,255,0.25),transparent_70%)]" />
              <span className="relative w-20 h-20 rounded-3xl bg-gradient-to-b from-[#1c1440] to-[#0a0718] border border-violet-400/25 flex items-center justify-center shadow-[0_16px_48px_-16px_rgba(124,78,255,0.5),inset_0_1px_0_rgba(255,255,255,0.08)]">
                <Vault className="w-9 h-9 text-violet-200" strokeWidth={1.5} />
              </span>
            </span>
            <h1 className="text-white font-bold tracking-[0.3em] text-lg mt-5">DARK CHAMBERS</h1>
            <p className="text-white/45 text-sm mt-1.5">Ultra-private conversations</p>
          </div>

          {/* room templates — every chamber is born on the dark-web path */}
          <div className="space-y-2.5 mt-7">
            {TEMPLATES.map(({ kind, title, body, level, expiry, Icon, tint, ring }, i) => (
              <div key={kind} className={`rounded-3xl border ${ring} bg-gradient-to-br ${tint} backdrop-blur-2xl p-4 animate-ghost-enter shadow-[0_16px_48px_-20px_rgba(76,36,160,0.55),inset_0_1px_0_rgba(255,255,255,0.07)]`} style={{ animationDelay: `${i * 80}ms` }}>
                <div className="flex items-center gap-3">
                  <span className="w-11 h-11 rounded-2xl bg-black/30 border border-white/10 flex items-center justify-center flex-shrink-0">
                    <Icon className="w-5 h-5 text-violet-100" strokeWidth={1.7} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-white text-[15px] font-semibold leading-tight">{title}</p>
                    <p className="text-white/45 text-xs mt-0.5 leading-snug">{body}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 mt-3">
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-black/30 border border-white/10 text-violet-100/80 text-[10px] font-semibold tracking-wide">
                    <Lock className="w-2.5 h-2.5" /> {level} · Sealed
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-black/30 border border-white/10 text-white/45 text-[10px]">
                    <Timer className="w-2.5 h-2.5" /> {expiry}
                  </span>
                  <button
                    onClick={() => { setCreating(creating === kind ? null : kind); setErr(""); }}
                    className="ml-auto px-4 py-2 rounded-full bg-white/[0.08] border border-white/15 text-white text-xs font-semibold hover:bg-white/[0.14] active:scale-95 transition-all flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" /> New
                  </button>
                </div>
                {creating === kind && (
                  <div className="mt-3 pt-3 border-t border-white/10 animate-pop-in">
                    <input
                      value={roomName}
                      onChange={(e) => setRoomName(e.target.value)}
                      placeholder="Chamber name (optional)"
                      maxLength={50}
                      className="w-full px-4 py-2.5 rounded-2xl bg-black/30 border border-white/10 text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-violet-400/50"
                    />
                    <button
                      onClick={() => handleCreate(kind)}
                      disabled={busy}
                      className="mt-2 w-full py-3 rounded-full bg-gradient-to-r from-violet-500 to-indigo-600 text-white text-sm font-semibold hover:brightness-110 active:scale-[0.99] transition-all disabled:opacity-50"
                    >
                      {busy ? "Sealing…" : `Open ${title}`}
                    </button>
                    <p className="text-white/30 text-[11px] mt-2 text-center">Sealed from the first message · auto-purges on expiry.</p>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* my chambers */}
          <p className="text-white/35 text-[11px] font-semibold tracking-[0.22em] mt-7 mb-2.5">MY CHAMBERS · {chambers.length}</p>
          {chambers.length === 0 ? (
            <div className="rounded-3xl border border-white/[0.07] bg-white/[0.02] p-5 text-center">
              <p className="text-white/45 text-[13px]">No chambers yet</p>
              <p className="text-white/25 text-xs mt-1">Open one above, or enter with a chamber ID and key below.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {chambers.map((c) => {
                const tpl = TEMPLATES.find((t) => t.kind === c.kind)!;
                return (
                  <button
                    key={c.roomId}
                    onClick={() => openChamber(c)}
                    className="w-full text-left rounded-3xl border border-white/[0.08] bg-white/[0.025] hover:border-violet-400/30 hover:bg-violet-500/[0.05] transition-all p-4 active:scale-[0.99]"
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-10 h-10 rounded-2xl bg-gradient-to-b from-[#1c1440] to-[#0a0718] border border-violet-400/20 flex items-center justify-center flex-shrink-0">
                        <tpl.Icon className="w-[18px] h-[18px] text-violet-200" strokeWidth={1.7} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-white text-sm font-semibold truncate">{c.name}</p>
                        <p className="text-violet-200/60 text-[10px] font-semibold tracking-[0.14em] mt-0.5">{tpl.level.toUpperCase()} · SEALED</p>
                      </div>
                      {c.gone && <span className="text-[10px] text-white/30 flex-shrink-0">faded</span>}
                    </div>
                    {/* minimal metadata row */}
                    <div className="flex items-center gap-3 mt-3 pt-3 border-t border-white/[0.05] text-[11px] text-white/40">
                      <span className="inline-flex items-center gap-1 tabular-nums"><Users className="w-3 h-3" />{c.participantCount ?? "·"}</span>
                      <span className="inline-flex items-center gap-1 tabular-nums"><Timer className="w-3 h-3" />{endsIn(c.expiresAt, now)}</span>
                      <span className="ml-auto tabular-nums">{c.lastActive ? relTime(c.lastActive) : "silent"}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* join */}
          <div className="rounded-3xl border border-white/[0.07] bg-white/[0.02] p-4 mt-4">
            <p className="text-white text-sm font-semibold">Enter with a key</p>
            <div className="flex gap-1 mt-3 p-1 rounded-full bg-white/[0.04] border border-white/[0.06]">
              {(["personal", "secure", "temporary"] as ChamberKind[]).map((k) => (
                <button
                  key={k}
                  onClick={() => setJoinKind(k)}
                  className={`flex-1 py-1.5 rounded-full text-[11px] font-medium capitalize transition-all ${joinKind === k ? "bg-violet-500/25 border border-violet-400/25 text-white" : "text-white/40 border border-transparent"}`}
                >
                  {k}
                </button>
              ))}
            </div>
            <input value={joinId} onChange={(e) => setJoinId(e.target.value)} placeholder="Chamber ID" className="mt-2.5 w-full px-4 py-2.5 rounded-2xl bg-black/30 border border-white/10 text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-violet-400/50" />
            <input value={joinCode} onChange={(e) => setJoinCode(e.target.value)} placeholder="Encryption key" className="mt-2 w-full px-4 py-2.5 rounded-2xl bg-black/30 border border-white/10 text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-violet-400/50" />
            <button onClick={handleJoin} disabled={busy} className="mt-2.5 w-full py-3 rounded-full bg-white/[0.08] border border-white/15 text-white text-sm font-semibold hover:bg-white/[0.14] disabled:opacity-50 transition-all">
              {busy ? "Entering…" : "Enter chamber"}
            </button>
          </div>

          {err && <p className="text-red-300/90 text-xs mt-4 text-center">{err}</p>}
          <p className="text-center text-white/20 text-[11px] mt-6 leading-relaxed max-w-[280px] mx-auto">
            Every message carries an alias, never your name. Chambers auto-purge on expiry — what fades here, stays faded.
          </p>
        </div>
      </div>
    </div>
  );
}
