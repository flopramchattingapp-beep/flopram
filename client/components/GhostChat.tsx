"use client";

import { useState, useEffect, useRef } from "react";
import { ArrowLeft, Ghost, EyeOff, Network } from "lucide-react";
import { ghostApi } from "@/lib/api";
import { generateEphemeralKey, encryptEphemeral, decryptEphemeral, setEphemeralKey, getEphemeralKey, wipeEphemeralKey, deriveDarkKey } from "@/lib/crypto";

export default function GhostChat({ initialRoomId, initialCode, onClose }: { initialRoomId?: string; initialCode?: string; onClose: () => void }) {
  const [roomId, setRoomId] = useState<string | null>(initialRoomId || null);
  const [code, setCode] = useState(initialCode || "");
  const [joinId, setJoinId] = useState("");
  const [roomName, setRoomName] = useState("");
  const [state, setState] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [identities, setIdentities] = useState<any[] | null>(null);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [darkMode, setDarkMode] = useState(false);
  const [onion, setOnion] = useState<string | null>(null);
  const [ephemeralId, setEphemeralId] = useState<string | null>(null);
  const [darkAlias, setDarkAlias] = useState<string | null>(null);
  const [hops, setHops] = useState<any[]>([]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialRoomId && initialCode) {
      ghostApi.join(initialRoomId, initialCode).catch(() => {});
    }
    return () => {
      if (roomId) wipeEphemeralKey(roomId);
    };
  }, []);

  const load = async () => {
    if (!roomId) return;
    try {
      if (darkMode) {
        const d: any = await ghostApi.darkMessages(roomId);
        setState(d.room);
        setOnion(d.room.onion || null);
        let k: string | null = getEphemeralKey(roomId);
        if (!k && code) {
          try { k = await deriveDarkKey(code, roomId); setEphemeralKey(roomId, k); } catch {}
        }
        if (k) {
          const dec = await Promise.all(d.messages.map(async (m: any) => {
            const ct = m.ciphertext || m.text;
            const plain = await decryptEphemeral(ct, k!).catch(() => "[decrypt failed - wrong key]");
            return { ...m, text: plain, alias: m.alias };
          }));
          setMessages(dec);
        } else {
          // fallback: show ciphertext with hint
          const fallback = d.messages.map((m: any) => ({ ...m, text: `Encrypted (key missing): ${String(m.ciphertext || m.text || "").slice(0, 30)}…` }));
          setMessages(fallback);
        }
        return;
      }
      const d: any = await ghostApi.messages(roomId);
      setState(d.room);
      setMessages(d.messages);
      if (d.identities) setIdentities(d.identities);
    } catch (e: any) { setErr(e.message || "Room unavailable"); }
  };

  useEffect(() => {
    load();
    if (roomId) { const iv = setInterval(load, 3000); return () => clearInterval(iv); }
  }, [roomId, darkMode]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages.length]);

  const handleDarkPurge = async () => {
    if (!roomId) return;
    if (!confirm("Purge dark chamber? All messages erased without trace.")) return;
    try { await ghostApi.darkPurge(roomId); wipeEphemeralKey(roomId); onClose(); } catch (e: any) { setErr(e.message); }
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 h-full bg-[#07070c] overflow-hidden">
      <div className={`flex items-center gap-3 px-4 py-3 border-b backdrop-blur-xl ${darkMode ? "border-emerald-500/20 bg-black/90" : "border-white/[0.06] bg-[#050508]/90"}`}>
        <button onClick={onClose} aria-label="Close ghost chat" className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/60 hover:text-white"><ArrowLeft className="w-4 h-4" /></button>
        <span className={`w-8 h-8 rounded-full flex items-center justify-center border ${darkMode ? "bg-emerald-500/10 border-emerald-500/20" : "bg-violet-500/10 border-violet-500/20"}`}>
          {darkMode ? <EyeOff className="w-4 h-4 text-emerald-300" /> : <Ghost className="w-4 h-4 text-violet-300" />}
        </span>
        <div className="min-w-0">
          <h2 className={`font-medium text-sm leading-none ${darkMode ? "text-emerald-300 font-mono tracking-wider" : "text-white"}`}>{state?.name || (darkMode ? "Dark Chamber" : "Ghost Mode")}</h2>
          {roomId && <p className="text-white/30 text-[11px] mt-0.5 font-mono truncate">{roomId.slice(0, 8)} · {darkMode && onion ? `onion ${onion.slice(0,16)}…` : `code ${code}`}</p>}
        </div>
        {darkMode && roomId && <span className="ml-auto px-2 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/20 text-emerald-300 text-[10px] font-mono">ONION 3-HOPS</span>}
        {roomId && !darkMode && !state?.revealed && (
          <button onClick={async () => { try { const d: any = await ghostApi.reveal(roomId); setIdentities(d.identities); load(); } catch {} }} className="ml-auto px-3 py-1 rounded-full bg-red-500/15 border border-red-500/20 text-red-400 text-xs hover:bg-red-500/25">Reveal</button>
        )}
        {roomId && darkMode && <button onClick={handleDarkPurge} className="ml-2 px-3 py-1 rounded-full bg-red-500/20 border border-red-500/30 text-red-300 text-xs">Purge</button>}
      </div>

      {!roomId ? (
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="flex items-center gap-2 p-2 rounded-xl bg-black border border-white/10">
            <span className={`text-xs font-mono ${darkMode ? "text-emerald-300" : "text-white/40"}`}>DarkWeb Mode</span>
            <button onClick={() => setDarkMode(!darkMode)} className={`ml-auto w-10 h-5 rounded-full p-0.5 transition ${darkMode ? "bg-emerald-600" : "bg-white/20"}`}>
              <span className={`block w-4 h-4 rounded-full bg-white transition ${darkMode ? "translate-x-5" : ""}`} />
            </button>
          </div>
          {darkMode && (
            <div className="p-4 rounded-2xl bg-emerald-500/[0.07] border border-emerald-500/20">
              <p className="text-emerald-300 text-sm font-mono font-bold flex items-center gap-2"><EyeOff className="w-4 h-4" /> DarkWeb Chamber</p>
              <p className="text-emerald-300/40 text-xs mt-1 font-mono">Onion-routed, E2EE, no logs, ephemeral aliases. Like Tor inside Flopram. Share onion link, messages auto-destruct.</p>
              <p className="text-emerald-300/30 text-[11px] mt-2 font-mono">3 hops: Guard → Middle → Exit · No IP · No metadata</p>
            </div>
          )}
          <div className={`p-4 rounded-2xl border ${darkMode ? "bg-emerald-500/[0.03] border-emerald-500/20" : "bg-violet-500/[0.07] border-violet-500/20"}`}>
            <p className={`text-sm font-medium ${darkMode ? "text-emerald-200 font-mono" : "text-white"}`}>{darkMode ? "Create Dark Chamber" : "Anonymous room"}</p>
            <p className={`text-xs mt-1 ${darkMode ? "text-emerald-300/40 font-mono" : "text-white/40"}`}>{darkMode ? "Ephemeral onion address, self-destructs after expiry. No traces." : "Random aliases until someone reveals. Self-destructs after expiry."}</p>
            <input value={roomName} onChange={(e) => setRoomName(e.target.value)} placeholder="Room name (optional)" className="mt-3 w-full px-3 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-violet-500/50" />
            <button onClick={async () => {
              try {
                if (darkMode) {
                  const d: any = await ghostApi.darkCreate(roomName.trim() || undefined, 60);
                  const k = await deriveDarkKey(d.ghostCode, d.darkOnion || d.roomId);
                  setEphemeralKey(d.roomId, k);
                  setRoomId(d.roomId); setCode(d.ghostCode); setOnion(d.darkOnion); setEphemeralId(d.ephemeralId); setDarkAlias(d.alias); setHops(Array.isArray(d.hops) ? d.hops : []);
                } else {
                  const d: any = await ghostApi.create(roomName.trim() || undefined, 60);
                  setRoomId(d.roomId); setCode(d.ghostCode);
                }
              } catch (e: any) { setErr(e.message || "Create failed"); }
            }} className={`mt-3 w-full py-2.5 rounded-xl text-white text-sm font-medium ${darkMode ? "bg-emerald-700 hover:bg-emerald-600 font-mono" : "bg-violet-600 hover:bg-violet-500"}`}>{darkMode ? "Create Dark Chamber (1h)" : "Create room (1 hour)"}</button>
            {darkMode && onion && <p className="text-emerald-300/50 text-[11px] mt-2 font-mono break-all">onion: flopram://{onion}/{roomId}#{code}</p>}
          </div>
          <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/[0.06]">
            <p className="text-white text-sm font-medium">Have an invite?</p>
            <div className="flex gap-2 mt-3">
              <input value={joinId} onChange={(e) => setJoinId(e.target.value)} placeholder="Room ID" className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white placeholder:text-white/30 focus:outline-none" />
              <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code" className="w-28 px-3 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white placeholder:text-white/30 focus:outline-none" />
              <button onClick={async () => {
                if (!joinId.trim() || !code.trim()) return;
                try {
                  if (darkMode) {
                    const d: any = await ghostApi.darkJoin(joinId.trim(), code.trim());
                    const k = await deriveDarkKey(code.trim(), joinId.trim());
                    setEphemeralKey(joinId.trim(), k);
                    setEphemeralId(d.ephemeralId); setDarkAlias(d.alias); setHops(Array.isArray(d.hops) ? d.hops : []);
                    setRoomId(joinId.trim());
                  } else {
                    await ghostApi.join(joinId.trim(), code.trim());
                    setRoomId(joinId.trim());
                  }
                } catch (e: any) { setErr(e.message || "Join failed"); }
              }} className={`px-4 rounded-xl text-white text-sm font-medium ${darkMode ? "bg-emerald-700 hover:bg-emerald-600" : "bg-emerald-600 hover:bg-emerald-500"}`}>Join</button>
            </div>
            {darkMode && <p className="text-emerald-300/30 text-[11px] mt-2 font-mono">Dark mode: your alias is ephemeral, onion-routed, not linked to your profile.</p>}
          </div>
          {err && <p className="text-red-400 text-xs">{err}</p>}
        </div>
      ) : (
        <>
          {darkMode && (
            <div className="px-4 py-2 bg-emerald-950/30 border-b border-emerald-500/20 flex items-center gap-2 overflow-x-auto">
              <span className="text-emerald-300 text-[11px] font-mono whitespace-nowrap flex items-center gap-1.5"><Network className="w-3.5 h-3.5" /> {Array.isArray(hops) && hops.length > 0 ? hops.map((h) => h.relay || h).join(" → ") : "Guard → Middle → Exit"} · E2EE · No logs</span>
              <span className="ml-auto text-emerald-400/50 text-[11px] font-mono whitespace-nowrap">{darkAlias || "Dark Alias"}</span>
            </div>
          )}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-2">
            {messages.length === 0 && <p className="text-center text-white/25 text-xs mt-10 font-mono">{darkMode ? "Dark chamber empty — onion messages vanish on purge" : "No messages yet — say something anonymous"}</p>}
            {messages.map((m) => {
              const ident = identities?.find((i) => i.alias === m.alias);
              return (
                <div key={m.id} className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[80%] px-3 py-2 rounded-2xl text-sm ${m.mine ? (darkMode ? "bg-emerald-700 text-white border border-emerald-500/20" : "bg-violet-600 text-white") : "bg-white/[0.06] text-white/90 border border-white/[0.06]"}`}>
                    <p className="text-[11px] opacity-50 mb-0.5 font-mono">{darkMode ? `${m.alias} · onion` : (ident ? `@${ident.username}` : m.alias)}{m.mine ? " (you)" : ""}</p>
                    {m.text}
                  </div>
                </div>
              );
            })}
            <div ref={endRef} />
          </div>
          <div className="flex-shrink-0 flex gap-2 px-4 py-3 border-t border-white/[0.06] bg-[#050508]/90 backdrop-blur-xl">
            <input value={text} onChange={(e) => setText(e.target.value)}
              onKeyDown={async (e) => {
                if (e.key === "Enter" && text.trim()) {
                  if (darkMode) {
                    const k = getEphemeralKey(roomId!);
                    if (!k) return;
                    const ct = await encryptEphemeral(text.trim(), k);
                    ghostApi.darkSend(roomId!, { ciphertext: ct, alias: darkAlias || "Dark", ephemeralId: ephemeralId || "anon" }).then((m: any) => { setMessages((prev) => [...prev, { id: m.id, text: text.trim(), alias: darkAlias, mine: true }]); setText(""); });
                  } else {
                    ghostApi.send(roomId!, text.trim()).then((m: any) => { setMessages((prev) => [...prev, m]); setText(""); });
                  }
                }
              }}
              placeholder={darkMode ? "Dark message… (onion, E2EE)" : "Type anonymously…"} className={`flex-1 px-4 py-2.5 rounded-full border text-sm placeholder:text-white/30 focus:outline-none ${darkMode ? "bg-black border-emerald-500/20 text-emerald-100 placeholder:text-emerald-300/30 focus:border-emerald-500/40 font-mono" : "bg-white/[0.06] border-white/10 text-white focus:border-violet-500/40"}`} />
            <button onClick={async () => {
              if (!text.trim()) return;
              if (darkMode) {
                const k = getEphemeralKey(roomId!);
                if (!k) return;
                const ct = await encryptEphemeral(text.trim(), k);
                ghostApi.darkSend(roomId!, { ciphertext: ct, alias: darkAlias || "Dark", ephemeralId: ephemeralId || "anon" }).then((m: any) => { setMessages((prev) => [...prev, { id: m.id, text: text.trim(), alias: darkAlias, mine: true }]); setText(""); });
              } else {
                ghostApi.send(roomId!, text.trim()).then((m: any) => { setMessages((prev) => [...prev, m]); setText(""); });
              }
            }} className={`px-5 rounded-full text-white text-sm font-medium ${darkMode ? "bg-emerald-700 hover:bg-emerald-600" : "bg-violet-600 hover:bg-violet-500"}`}>Send</button>
          </div>
          {err && <p className="text-red-400 text-xs px-4 pb-2">{err}</p>}
        </>
      )}
    </div>
  );
}
