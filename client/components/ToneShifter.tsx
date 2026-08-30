"use client";

import { useState } from "react";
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
    <div className="bg-gray-900 border border-gray-700 rounded-xl shadow-2xl overflow-hidden max-w-lg w-full">
      <div className="px-4 py-3 border-b border-gray-700 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-white">Tone Shifter</h3>
        <button onClick={onClose} className="text-gray-400 hover:text-white">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <div className="p-4">
        <div className="bg-gray-800 rounded-lg p-3 mb-4">
          <p className="text-[11px] text-gray-400 mb-1">Original</p>
          <p className="text-sm text-gray-200 leading-relaxed">{text}</p>
        </div>

        <div className="flex gap-2 mb-4 flex-wrap">
          {TONES.map((tone) => (
            <button
              key={tone}
              onClick={() => handleTone(tone)}
              disabled={loading}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                activeTone === tone
                  ? "bg-green-600 text-white"
                  : "bg-gray-800 text-gray-300 hover:bg-gray-700 border border-gray-700"
              } ${loading ? "opacity-50 cursor-not-allowed" : ""}`}
            >
              {tone}
            </button>
          ))}
        </div>

        {loading && (
          <div className="flex items-center justify-center py-6">
            <div className="w-5 h-5 border-2 border-green-500 border-t-transparent rounded-full animate-spin" />
            <span className="ml-2 text-sm text-gray-400">Shifting tone...</span>
          </div>
        )}

        {result && !loading && (
          <div className="space-y-3">
            <div className="bg-gray-800 rounded-lg p-3 border border-green-600/30">
              <p className="text-[11px] text-green-400 mb-1">Rewritten ({activeTone})</p>
              <p className="text-sm text-gray-200 leading-relaxed">{result}</p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  onShifted(result);
                  onClose();
                }}
                className="flex-1 px-4 py-2.5 bg-green-600 text-white text-sm font-medium rounded-lg hover:bg-green-500 transition-colors"
              >
                Use This
              </button>
              <button
                onClick={onClose}
                className="px-4 py-2.5 bg-gray-800 text-gray-300 text-sm rounded-lg border border-gray-700 hover:bg-gray-700 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {!result && !loading && (
          <p className="text-center text-gray-500 text-sm py-4">Select a tone above to rewrite your message</p>
        )}
      </div>
    </div>
  );
}
