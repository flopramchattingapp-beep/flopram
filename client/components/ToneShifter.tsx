"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { featuresApi } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";

const TONES = ["Dry", "Casual", "Warm", "Formal", "Urgent"];

interface ToneShifterProps {
  text: string;
  onShifted: (newText: string) => void;
  onClose: () => void;
}

export default function ToneShifter({ text, onShifted, onClose }: ToneShifterProps) {
  const [activeTone, setActiveTone] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { addToast } = useToast();

  const handleTone = async (tone: string) => {
    setActiveTone(tone);
    setLoading(true);
    setResult(null);
    try {
      const data = await featuresApi.toneShift(text, tone);
      setResult(data.rewritten || data.text || data.result || data);
    } catch {
      addToast("Error", "Failed to shift tone");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-[#0a0f1c]/95 backdrop-blur-2xl border border-cyan-300/[0.16] rounded-3xl shadow-2xl overflow-hidden max-w-lg w-full">
      <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
          <h3 className="text-sm font-semibold text-white">Rewrite with Flopram AI</h3>
        </div>
        <button onClick={onClose} aria-label="Close" className="w-7 h-7 rounded-full bg-white/[0.06] flex items-center justify-center text-white/50 hover:text-white">
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <div className="p-4">
        <div className="bg-white/[0.04] border border-white/[0.06] rounded-2xl p-3 mb-3">
          <p className="text-[10px] font-bold tracking-[0.14em] text-white/35 mb-1">ORIGINAL</p>
          <p className="text-sm text-white/85 leading-relaxed">{text}</p>
        </div>

        <div className="flex gap-1.5 mb-3 flex-wrap">
          {TONES.map((tone) => (
            <button
              key={tone}
              onClick={() => handleTone(tone)}
              disabled={loading}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all active:scale-95 ${
                activeTone === tone
                  ? "bg-gradient-to-r from-[#2f7bff] to-[#0ea5e9] text-white"
                  : "bg-white/[0.05] text-white/60 hover:text-white hover:bg-white/[0.09] border border-white/10"
              } ${loading ? "opacity-50 cursor-not-allowed" : ""}`}
            >
              {tone}
            </button>
          ))}
        </div>

        {loading && (
          <div className="flex items-center justify-center py-6">
            <div className="w-5 h-5 border-2 border-cyan-300/30 border-t-cyan-300 rounded-full animate-spin" />
            <span className="ml-2 text-sm text-white/45">Rewriting…</span>
          </div>
        )}

        {result && !loading && (
          <div className="space-y-3">
            <div className="rounded-2xl p-3 border border-cyan-300/20 bg-cyan-400/[0.06]">
              <p className="text-[10px] font-bold tracking-[0.14em] text-cyan-200 mb-1">FLOPRAM AI · {activeTone?.toUpperCase()}</p>
              <p className="text-sm text-white/90 leading-relaxed">{result}</p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  onShifted(result);
                  onClose();
                }}
                className="flex-1 px-4 py-2.5 bg-gradient-to-r from-[#2f7bff] to-[#0ea5e9] text-white text-sm font-semibold rounded-full hover:brightness-110 transition-all"
              >
                Use this
              </button>
              <button
                onClick={onClose}
                className="px-4 py-2.5 bg-white/[0.06] text-white/70 text-sm rounded-full border border-white/10 hover:bg-white/10 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {!result && !loading && (
          <p className="text-center text-white/30 text-sm py-4">Select a tone above to rewrite your message</p>
        )}
      </div>
    </div>
  );
}
