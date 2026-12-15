"use client";

import { useState, useRef } from "react";
import { Check, Link2, X, ImagePlus, Loader2 } from "lucide-react";

export interface WallpaperOption {
  id: string;
  name: string;
}

export const WALLPAPERS: WallpaperOption[] = [
  { id: "none", name: "Default" },
  { id: "flopram:abyss", name: "Abyss" },
  { id: "flopram:aurora", name: "Aurora" },
  { id: "flopram:nebula", name: "Nebula" },
  { id: "flopram:grid", name: "Grid" },
  { id: "flopram:tide", name: "Tide" },
];

/** A stored value is either null/Default, a flopram: preset, or an image URL. */
export function isPresetWallpaper(value: string | null | undefined): boolean {
  return !!value && value.startsWith("flopram:");
}

function presetStyle(id: string): React.CSSProperties {
  switch (id) {
    case "flopram:abyss":
      return { background: "radial-gradient(90% 60% at 50% 20%, rgba(47,123,255,0.16), transparent 65%), linear-gradient(180deg, #060a14 0%, #020409 100%)" };
    case "flopram:aurora":
      return { background: "radial-gradient(80% 45% at 80% 0%, rgba(34,211,238,0.16), transparent 60%), radial-gradient(70% 50% at 15% 100%, rgba(47,123,255,0.12), transparent 60%), linear-gradient(180deg, #05080f 0%, #020409 100%)" };
    case "flopram:nebula":
      return { background: "radial-gradient(70% 45% at 20% 15%, rgba(124,58,237,0.14), transparent 60%), radial-gradient(60% 40% at 85% 85%, rgba(47,123,255,0.10), transparent 60%), linear-gradient(180deg, #070612 0%, #020409 100%)" };
    case "flopram:grid":
      return {
        backgroundColor: "#04060d",
        backgroundImage: "radial-gradient(rgba(125,180,255,0.14) 1px, transparent 1px)",
        backgroundSize: "22px 22px",
      };
    case "flopram:tide":
      return { background: "linear-gradient(180deg, #04202b 0%, #031420 45%, #020409 100%)" };
    default:
      return {};
  }
}

/**
 * Renders a wallpaper behind conversation content. Presets are pure CSS
 * (offline-safe); anything else is treated as an image URL, preserving
 * the long-standing custom-wallpaper behavior.
 */
export function WallpaperArt({ id, className = "" }: { id: string | null | undefined; className?: string }) {
  if (!id || id === "none") return null;
  if (isPresetWallpaper(id)) {
    return <div aria-hidden className={`absolute inset-0 pointer-events-none ${className}`} style={presetStyle(id)} />;
  }
  return (
    <div
      aria-hidden
      className={`absolute inset-0 pointer-events-none opacity-20 ${className}`}
      style={{ backgroundImage: `url(${id})`, backgroundSize: "cover", backgroundPosition: "center" }}
    />
  );
}

interface WallpaperPickerProps {
  value: string | null;
  onSelect: (value: string | null) => void;
  onClose: () => void;
  saving?: boolean;
}

/**
 * Chat wallpaper picker: coded Flopram presets, a custom image URL field,
 * and Default. The parent persists via chatsApi.setWallpaper — no new
 * backend needed.
 */
export default function WallpaperPicker({ value, onSelect, onClose, saving = false }: WallpaperPickerProps) {
  const [customUrl, setCustomUrl] = useState(
    value && !isPresetWallpaper(value) && value !== "none" ? value : ""
  );
  const [urlError, setUrlError] = useState("");
  const [linkOk, setLinkOk] = useState<boolean | null>(null);
  const [deviceDataUrl, setDeviceDataUrl] = useState<string | null>(null);
  const [deviceName, setDeviceName] = useState("");
  const [processing, setProcessing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const current = value || "none";

  /** Shrink a device photo on-device so it stores as a compact data URL —
      no upload endpoint needed, works fully offline. */
  const processDeviceFile = (file: File) => {
    if (!file.type.startsWith("image/")) {
      setUrlError("Choose an image file.");
      return;
    }
    setProcessing(true);
    setUrlError("");
    const objUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const draw = (maxSide: number, quality: number) => {
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("canvas unavailable");
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          return canvas.toDataURL("image/jpeg", quality);
        };
        let url = draw(1280, 0.72);
        if (url.length > 900_000) url = draw(800, 0.6);
        setDeviceDataUrl(url);
        setDeviceName(file.name);
      } catch {
        setUrlError("Couldn't read that photo. Try another image.");
      } finally {
        URL.revokeObjectURL(objUrl);
        setProcessing(false);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      setProcessing(false);
      setUrlError("Couldn't read that photo. Try another image.");
    };
    img.src = objUrl;
  };

  const useCustom = () => {
    const url = customUrl.trim();
    if (!url) {
      setUrlError("Paste an image link first.");
      return;
    }
    if (!/^https?:\/\/.+/i.test(url)) {
      setUrlError("Use a full https:// image link.");
      return;
    }
    if (linkOk !== true) {
      setUrlError("That link couldn't be loaded as an image. Use a direct image link (page links from photo apps won't load).");
      return;
    }
    setUrlError("");
    onSelect(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-label="Chat wallpaper">
      <div className="absolute inset-0 bg-black/65 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full sm:max-w-md bg-[#0b1120] border border-white/10 rounded-t-[28px] sm:rounded-[28px] p-5 pb-8 sm:pb-5 shadow-2xl animate-sheet-up max-h-[85vh] overflow-y-auto">
        <div className="w-12 h-1.5 bg-white/15 rounded-full mx-auto mb-4 sm:hidden" />
        <div className="flex items-center gap-2 mb-1">
          <p className="text-white font-semibold text-[15px] flex-1">Chat wallpaper</p>
          <button onClick={onClose} aria-label="Close wallpaper picker" className="w-8 h-8 rounded-full bg-white/[0.06] flex items-center justify-center text-white/60 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-white/40 text-xs mb-4">Applies to this conversation for everyone in it.</p>

        <div className="grid grid-cols-3 gap-2.5">
          {WALLPAPERS.map((w) => {
            const selected = current === w.id || (w.id === "none" && !value);
            return (
              <button
                key={w.id}
                onClick={() => onSelect(w.id === "none" ? null : w.id)}
                disabled={saving}
                className={`relative h-24 rounded-2xl overflow-hidden border transition-all active:scale-95 disabled:opacity-50 ${
                  selected ? "border-cyan-300/60 shadow-[0_0_18px_-6px_rgba(56,189,248,0.7)]" : "border-white/10 hover:border-white/25"
                }`}
                aria-label={`${w.name} wallpaper`}
                aria-pressed={selected}
              >
                {w.id === "none" ? (
                  <span data-preserve-wallpaper-preview className="absolute inset-0 bg-[#04060d] flex items-center justify-center">
                    <span className="w-8 h-8 rounded-full border-2 border-dashed border-white/25" />
                  </span>
                ) : (
                  <WallpaperArt id={w.id} />
                )}
                {selected && (
                  <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-cyan-400 text-[#020409] flex items-center justify-center">
                    <Check className="w-3 h-3" strokeWidth={3} />
                  </span>
                )}
                <span className="absolute bottom-1 left-0 right-0 text-center text-[10px] font-medium text-white/80 drop-shadow">
                  {w.name}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
          <p className="text-[11px] font-semibold tracking-[0.14em] text-white/35 mb-2">DEVICE PHOTO</p>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) processDeviceFile(f);
            }}
          />
          {!deviceDataUrl ? (
            <button
              onClick={() => fileRef.current?.click()}
              disabled={processing || saving}
              className="w-full py-2.5 rounded-xl border border-dashed border-white/20 text-white/70 text-sm font-medium hover:bg-white/[0.05] hover:text-white disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {processing ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImagePlus className="w-4 h-4" />}
              {processing ? "Reading photo…" : "Choose from this device"}
            </button>
          ) : (
            <div className="flex items-center gap-3">
              <img src={deviceDataUrl} alt="Wallpaper preview" className="w-16 h-16 rounded-xl object-cover border border-white/10 flex-shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-white truncate">{deviceName || "Photo ready"}</p>
                <p className="text-[11px] text-emerald-300">Ready — stored on your chats, works offline</p>
              </div>
              <button
                onClick={() => onSelect(deviceDataUrl)}
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#2f7bff] to-[#0ea5e9] text-white text-sm font-semibold hover:brightness-110 disabled:opacity-50 flex-shrink-0"
              >
                Use
              </button>
              <button
                onClick={() => { setDeviceDataUrl(null); setDeviceName(""); }}
                aria-label="Remove device photo"
                className="w-8 h-8 rounded-full bg-white/[0.06] flex items-center justify-center text-white/50 hover:text-white flex-shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <div className="mt-2.5 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
          <p className="text-[11px] font-semibold tracking-[0.14em] text-white/35 mb-2">IMAGE LINK</p>
          <div className="flex gap-2">
            <div className="relative flex-1 min-w-0">
              <Link2 className="w-4 h-4 text-white/30 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={customUrl}
                onChange={(e) => { setCustomUrl(e.target.value); setLinkOk(null); setUrlError(""); }}
                placeholder="https://…"
                inputMode="url"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white/[0.05] border border-white/10 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-300/40"
              />
            </div>
            <button
              onClick={useCustom}
              disabled={saving || !customUrl.trim() || linkOk !== true}
              className="px-4 rounded-xl bg-gradient-to-r from-[#2f7bff] to-[#0ea5e9] text-white text-sm font-semibold hover:brightness-110 disabled:opacity-40 flex-shrink-0"
            >
              Use
            </button>
          </div>
          {customUrl.trim() && (
            <div className="mt-2.5 flex items-center gap-3">
              {/* Hidden probe: only links that actually load as images can be saved. */}
              <img
                src={customUrl.trim()}
                alt=""
                aria-hidden
                className="hidden"
                onLoad={() => { setLinkOk(true); setUrlError(""); }}
                onError={() => setLinkOk(false)}
              />
              <span className="w-16 h-16 rounded-xl border border-white/10 bg-black/30 overflow-hidden flex-shrink-0 flex items-center justify-center">
                {linkOk === true ? (
                  <img src={customUrl.trim()} alt="Link preview" className="w-full h-full object-cover" />
                ) : (
                  <span className="text-[10px] text-white/30 px-1 text-center leading-tight">
                    {linkOk === false ? "Won't load" : "Checking…"}
                  </span>
                )}
              </span>
              <p className="text-[11px] text-white/40 leading-snug">
                {linkOk === false
                  ? "That link won't load as an image. Use a direct image link — share-page links from photo apps don't work."
                  : linkOk === true
                    ? "Looks good — tap Use to apply it."
                    : "Checking the link…"}
              </p>
            </div>
          )}
          {urlError && <p className="text-rose-300 text-xs mt-2">{urlError}</p>}
        </div>
      </div>
    </div>
  );
}
