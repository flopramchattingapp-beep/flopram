"use client";

import { Sparkles, X } from "lucide-react";

interface TranslationViewProps {
  text: string;
  onClose: () => void;
}

/**
 * Compact inline translation card, clearly identified as Flopram AI.
 * Kept small so AI chrome never overwhelms the conversation.
 */
export default function TranslationView({ text, onClose }: TranslationViewProps) {
  return (
    <div className="mt-1.5 rounded-xl border border-cyan-300/[0.16] bg-cyan-400/[0.06] px-2.5 py-1.5">
      <div className="flex items-center gap-1.5 mb-0.5">
        <Sparkles className="w-3 h-3 text-cyan-300" />
        <span className="text-[9px] font-bold tracking-[0.14em] text-cyan-200">FLOPRAM AI · TRANSLATION</span>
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
