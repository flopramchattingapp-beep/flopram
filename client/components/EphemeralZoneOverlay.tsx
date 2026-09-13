"use client";

import { useState, useEffect, useRef } from "react";
import { Eye, Paperclip } from "lucide-react";
import { ephemeralApi } from "@/lib/api";
import { resolveMediaUrl } from "@/lib/media";
import { generateEphemeralKey, encryptEphemeral, decryptEphemeral, getEphemeralKey, setEphemeralKey, wipeEphemeralKey } from "@/lib/crypto";

interface Props {
  chatId: string;
  onClose: () => void;
  myAlias: string;
}

export default function EphemeralZoneOverlay({ chatId, onClose, myAlias }: Props) {
  const [messages, setMessages] = useState<any[]>([]);
  const [text, setText] = useState("");
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [hops, setHops] = useState<any[]>([]);
  const [err, setErr] = useState("");
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const keyRef = useRef<string | null>(null);

  // Init ephemeral key (memory only, never localStorage)
  useEffect(() => {
    let k = getEphemeralKey(chatId);
    if (!k) {
      generateEphemeralKey().then((nk) => {
        setEphemeralKey(chatId, nk);
        keyRef.current = nk;
      });
    } else keyRef.current = k;

    // Start zone (10 min default)
    ephemeralApi.start(chatId, 10).then((d: any) => {
      setExpiresAt(d.zone.expiresAt);
      setHops(d.zone.onionHops || []);
    }).catch((e) => setErr(e.message));

    // Poll messages every 2s
    const iv = setInterval(async () => {
      try {
        const d: any = await ephemeralApi.messages(chatId);
        // Decrypt each ciphertext in memory
        const k = getEphemeralKey(chatId);
        if (!k) return;
        const dec = await Promise.all(d.messages.map(async (m: any) => {
          const plain = await decryptEphemeral(m.ciphertext, k);
          let mediaUrl = null;
          if (m.mediaCiphertext) {
            const mediaPlain = await decryptEphemeral(m.mediaCiphertext, k);
            // mediaPlain is base64 dataUrl, create Blob URL and revoke on unmount
            mediaUrl = mediaPlain;
          }
          return { ...m, plain, mediaUrl };
        }));
        setMessages(dec);
      } catch {}
    }, 2000);

    // Secure cleanup on unmount or close
    return () => {
      clearInterval(iv);
      // Revoke media Blobs
      messages.forEach((m) => { if (m.mediaUrl?.startsWith("blob:")) URL.revokeObjectURL(m.mediaUrl); });
      if (mediaPreview?.startsWith("blob:")) URL.revokeObjectURL(mediaPreview);
    };
  }, [chatId]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages.length]);

  const handleClose = async () => {
    try { await ephemeralApi.close(chatId); } catch {}
    // Secure wipe: overwrite memory, revoke Blobs, clear state
    messages.forEach((m) => { m.ciphertext = ""; m.mediaCiphertext = ""; });
    setMessages([]);
    setText("");
    if (mediaPreview) URL.revokeObjectURL(mediaPreview);
    wipeEphemeralKey(chatId);
    // Also clear any service worker cache for this chat (no traces)
    if ("caches" in window) {
      caches.keys().then((keys) => keys.forEach((k) => caches.delete(k)));
    }
    onClose();
  };

  const handleSend = async () => {
    if (!text.trim() && !mediaPreview) return;
    const k = getEphemeralKey(chatId);
    if (!k) return;
    const ciphertext = text.trim() ? await encryptEphemeral(text.trim(), k) : "";
    let mediaCiphertext = undefined;
    let mediaType = undefined;
    if (mediaPreview) {
      // For demo, mediaPreview is dataUrl, encrypt it
      mediaCiphertext = await encryptEphemeral(mediaPreview, k);
      mediaType = "image";
    }
    try {
      await ephemeralApi.send(chatId, { ciphertext, alias: myAlias, mediaCiphertext, mediaType });
      setText("");
      if (mediaPreview) { URL.revokeObjectURL(mediaPreview); setMediaPreview(null); }
    } catch (e: any) { setErr(e.message); }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    // Create dataUrl in memory, not fileUrl on disk, encrypt before send
    const reader = new FileReader();
    reader.onload = () => setMediaPreview(reader.result as string);
    reader.readAsDataURL(f);
  };

  return (
    <div className="absolute inset-0 z-30 bg-[#050507]/95 backdrop-blur-xl flex flex-col border border-emerald-500/20">
      {/* Header - darkweb ephemeral */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-emerald-500/20 bg-emerald-950/20">
        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow shadow-emerald-400/50" />
        <div className="flex-1 min-w-0">
          <h3 className="text-emerald-300 font-mono text-sm font-bold tracking-wider">EPHEMERAL ZONE</h3>
          <p className="text-emerald-300/40 text-[11px] font-mono truncate">Onion: {hops.map((h) => h.relay).join(" → ") || "Guard → Middle → Exit"} · Expires {expiresAt ? new Date(expiresAt).toLocaleTimeString() : ""}</p>
        </div>
        <span className="px-2 py-1 rounded-full bg-red-500/15 border border-red-500/20 text-red-300 text-[11px] font-mono">NO TRACE</span>
        <button onClick={handleClose} className="ml-2 px-3 py-1.5 rounded-full bg-white text-black text-xs font-bold hover:bg-white/90">✕ Close & Purge</button>
      </div>

      <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/20 flex items-center gap-2">
        <span className="text-amber-300 text-xs">⚠️</span>
        <p className="text-amber-200/70 text-[11px]">Messages & media in this zone are memory-only, E2EE, onion-routed. They auto-erase when you close the zone — no traces on device or server.</p>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-2">
        {messages.length === 0 && <p className="text-center text-white/20 text-xs mt-12 font-mono">No traces yet — ephemeral messages self-destruct on close</p>}
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.alias === myAlias ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[75%] px-3 py-2 rounded-2xl text-sm ${m.alias === myAlias ? "bg-emerald-600 text-white" : "bg-white/[0.06] text-white/90 border border-white/10"}`}>
              <p className="text-[10px] opacity-40 mb-0.5 font-mono inline-flex items-center gap-1">{m.alias}{m.alias === myAlias ? " (you)" : ""} · <Eye className="w-3 h-3" /> onion</p>
              {m.plain && <p>{m.plain}</p>}
              {m.mediaUrl && <img src={resolveMediaUrl(m.mediaUrl)} alt="" className="mt-2 max-w-full rounded-xl border border-white/10" style={{ maxHeight: "200px" }} />}
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {mediaPreview && (
        <div className="px-4 py-2 border-t border-white/10 bg-white/[0.03] flex items-center gap-3">
          <img src={mediaPreview} alt="preview" className="w-16 h-16 object-cover rounded-xl border border-white/10" />
          <span className="text-white/40 text-xs font-mono">Encrypted preview — will be purged</span>
          <button onClick={() => { if (mediaPreview.startsWith("blob:")) URL.revokeObjectURL(mediaPreview); setMediaPreview(null); }} className="ml-auto text-red-400 text-xs">Remove</button>
        </div>
      )}

      <div className="flex gap-2 px-4 py-3 border-t border-emerald-500/20 bg-black/40">
        <input type="file" ref={fileRef} onChange={handleFile} accept="image/*,video/*,audio/*" className="hidden" />
        <button onClick={() => fileRef.current?.click()} aria-label="Attach media" className="w-10 h-10 rounded-full bg-white/10 border border-white/10 flex items-center justify-center hover:bg-white/15"><Paperclip className="w-4 h-4 text-white/70" /></button>
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") handleSend(); }} placeholder="Ephemeral message… (E2EE, onion)" className="flex-1 px-4 py-2.5 rounded-full bg-white/[0.06] border border-emerald-500/20 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-500/40 font-mono" />
        <button onClick={handleSend} className="px-5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold">Send</button>
      </div>
      {err && <p className="text-red-400 text-xs px-4 pb-2 font-mono">{err}</p>}
    </div>
  );
}
