"use client";

import { useState, useEffect } from "react";
import { launchApi } from "@/lib/api";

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

  useEffect(() => {
    launchApi.getStickerPacks().then((data) => { setPacks(data); if (data.length) setActivePack(data[0].id); }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const active = packs.find(p => p.id === activePack);

  return (
    <div className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl overflow-hidden w-72">
      <div className="flex items-center justify-between px-3 py-2 border-b border-gray-800">
        <div className="flex gap-1 overflow-x-auto max-w-[200px]">{packs.map(p => <button key={p.id} onClick={() => setActivePack(p.id)} className={`px-2 py-1 rounded text-xs whitespace-nowrap ${activePack === p.id ? "bg-green-600 text-white" : "text-gray-400 hover:text-white"}`}>{p.name}{p.premium ? " 👑" : ""}</button>)}</div>
        <button onClick={onClose} className="text-gray-400 hover:text-white"><svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg></button>
      </div>
      <div className="p-3">
        {loading ? <p className="text-gray-500 text-center text-sm py-4">Loading...</p> :
         !active ? <p className="text-gray-500 text-center text-sm py-4">No sticker packs available</p> :
         <div className="grid grid-cols-4 gap-2">{active.stickers.map(s => <button key={s.id} onClick={() => onSelect(s.imageUrl)} className="aspect-square bg-gray-800 rounded-lg p-1 hover:bg-gray-700 transition-colors"><img src={s.imageUrl} alt="" className="w-full h-full object-contain" /></button>)}</div>}
      </div>
    </div>
  );
}
