"use client";

import { Languages, X } from "lucide-react";

interface TranslationViewProps {
  text: string;
  onClose: () => void;
}

/**
 * Inline translation card rendered under the original message text.
 * Replaces the old alert()-based translation popup.
 */
export default function TranslationView({ text, onClose }: TranslationViewProps) {
  return (
    <div className="mt-1.5 rounded-lg border border-violet-500/20 bg-violet-500/[0.07] px-2.5 py-1.5">
      <div className="flex items-center gap-1.5 mb-0.5">
        <Languages className="w-3 h-3 text-violet-400" />
        <span className="text-[10px] font-medium uppercase tracking-wide text-violet-400">Translation</span>
        <button
          onClick={(e) => { e.stopPropagation(); onClose(); }}
          aria-label="Hide translation"
          className="ml-auto p-0.5 rounded text-white/30 hover:text-white transition-colors"
        >
          <X className="w-3 h-3" />
        </button>
      </div>
      <p className="text-[13px] leading-5 text-white/85 whitespace-pre-wrap">{text}</p>
    </div>
  );
}
