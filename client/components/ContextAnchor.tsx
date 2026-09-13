"use client";

import { useState } from "react";
import { MapPin, Check, X } from "lucide-react";
import { featuresApi } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";

interface ContextAnchorProps {
  messageId: string;
  isOwn: boolean;
  onAnchor?: () => void;
}

export default function ContextAnchor({ messageId, isOwn, onAnchor }: ContextAnchorProps) {
  const [anchored, setAnchored] = useState(false);
  const [loading, setLoading] = useState(false);
  const [label, setLabel] = useState("");
  const [showInput, setShowInput] = useState(false);
  const { addToast } = useToast();

  if (!isOwn) return null;

  const handleAnchor = () => {
    if (anchored) return;
    setShowInput(true);
  };

  const confirmAnchor = async () => {
    setLoading(true);
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000 });
      });
      await featuresApi.setAnchor(
        messageId,
        pos.coords.latitude,
        pos.coords.longitude,
        50,
        label || "Location anchor"
      );
      setAnchored(true);
      setShowInput(false);
      setLabel("");
      onAnchor?.();
    } catch {
      addToast("Error", "Failed to get location or set anchor");
    } finally {
      setLoading(false);
    }
  };

  if (anchored) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-green-600/20 text-green-400 text-[10px] rounded-full border border-green-600/30">
        <MapPin className="w-3 h-3" /> Anchored
      </span>
    );
  }

  if (showInput) {
    return (
      <div className="inline-flex items-center gap-1 mt-1" onClick={(e) => e.stopPropagation()}>
        <input
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Anchor label..."
          className="w-28 px-2 py-1 text-[11px] bg-gray-800 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-green-500"
          onKeyDown={(e) => e.key === "Enter" && confirmAnchor()}
          autoFocus
        />
        <button
          onClick={confirmAnchor}
          disabled={loading}
          className="px-2 py-1 text-[11px] bg-green-600 text-white rounded-lg hover:bg-green-500 transition-colors disabled:opacity-50"
        >
          {loading ? "..." : <Check className="w-3.5 h-3.5" />}
        </button>
        <button
          onClick={() => { setShowInput(false); setLabel(""); }}
          className="px-2 py-1 text-[11px] bg-gray-700 text-gray-300 rounded-lg hover:bg-gray-600 transition-colors"
          aria-label="Cancel anchor"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <button
      onClick={handleAnchor}
      className="p-1 text-gray-500 hover:text-green-400 transition-colors"
      title="Anchor to location"
    >
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    </button>
  );
}
