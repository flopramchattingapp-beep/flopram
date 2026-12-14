"use client";

import { useState, useEffect } from "react";
import { launchApi } from "@/lib/api";
import { Crown, X, Lock, Plus } from "lucide-react";
import SafeImage from "@/components/ui/SafeImage";

interface Sticker { id: string; imageUrl: string; emoji?: string; }
interface Pack { id: string; name: string; stickers: Sticker[]; premium: boolean; }

interface StickerPickerProps {
  onSelect: (stickerUrl: string) => void;
  onClose: () => void;
}

export default function StickerPicker({ onSelect, onClose }: StickerPickerProps) {
  const [packs, setPacks] = useState<Pack[]>([]);
  const [activePack, setActivePack] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tier, setTier] = useState("free");
  const [lockedNote, setLockedNote] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    launchApi.getStickerPacks().then((data) => { setPacks(data); if (data.length) setActivePack(data[0].id); }).catch(() => {}).finally(() => setLoading(false));
    launchApi.getSubscription().then((s: any) => setTier(s?.effectiveTier || s?.tier || "free")).catch(() => {});
  }, []);

  const active = packs.find(p => p.id === activePack);
  const activeLocked = !!active?.premium && tier === "free";

  return (
    <div className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl overflow-hidden w-72">
      <div className="flex items-center justify-between px-3 py-2 border-b border-gray-800">
        <div className="flex gap-1 overflow-x-auto max-w-[150px]">{packs.map(p => <button key={p.id} onClick={() => setActivePack(p.id)} className={`px-2 py-1 rounded text-xs whitespace-nowrap flex items-center gap-1 ${activePack === p.id ? "bg-green-600 text-white" : "text-gray-400 hover:text-white"}`}>{p.name}{p.premium && <Crown className="w-3 h-3" />}</button>)}</div>
        <div className="flex items-center gap-1">
          <input
            id="flopram-create-sticker"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onSelect(URL.createObjectURL(file));
              event.currentTarget.value = "";
              setCreating(false);
            }}
          />
          <button
            type="button"
            onClick={() => document.getElementById("flopram-create-sticker")?.click()}
            disabled={creating}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 bg-white/10 text-white text-[10px] font-medium hover:bg-white/15"
          >
            <Plus className="w-3 h-3" /> Create
          </button>
          <button onClick={onClose} className="text-gray-400 hover:text-white"><X className="w-4 h-4" /></button>
        </div>
      </div>
      <div className="p-3">
        {loading ? <p className="text-gray-500 text-center text-sm py-4">Loading...</p> :
         !active ? <p className="text-gray-500 text-center text-sm py-4">No sticker packs available</p> :
         activeLocked ? (
           <button onClick={() => { setLockedNote(true); setTimeout(() => setLockedNote(false), 2600); }} className="w-full py-4 flex flex-col items-center gap-2 text-center">
             <span className="w-11 h-11 rounded-full bg-yellow-500/10 border border-yellow-500/30 flex items-center justify-center">
               <Lock className="w-5 h-5 text-yellow-400" />
             </span>
             <span className="text-xs text-white/70 font-medium">{active.name} is a Premium pack</span>
             <span className="text-[11px] text-white/40">
               {lockedNote ? "Upgrade in Settings → Subscription" : "Tap to learn more"}
             </span>
           </button>
         ) :
          <div className="grid grid-cols-4 gap-2">{active.stickers.map(s => <button key={s.id} onClick={() => onSelect(s.imageUrl)} aria-label="Send sticker" className="aspect-square bg-gray-800 rounded-lg p-1 hover:bg-gray-700 transition-colors overflow-hidden"><SafeImage src={s.imageUrl} alt="" className="w-full h-full" imgClassName="w-full h-full object-contain" fallback={<span className="w-full h-full block" />} /></button>)}</div>}
      </div>
    </div>
  );
}
