"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { FEATURE_GUIDES, shouldShowGuide, markGuideSeen } from "@/lib/onboarding";

export function useFeatureGuide(featureId: string) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (shouldShowGuide(featureId)) setShow(true);
  }, [featureId]);
  const dismiss = () => {
    markGuideSeen(featureId);
    setShow(false);
  };
  const guide = FEATURE_GUIDES[featureId];
  return { show, guide, dismiss };
}

export default function FeatureGuideModal({ featureId, onClose }: { featureId: string; onClose: () => void }) {
  const guide = FEATURE_GUIDES[featureId];
  if (!guide) return null;
  const handleClose = () => {
    markGuideSeen(featureId);
    onClose();
  };
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={handleClose}>
      <div className="w-full max-w-sm rounded-2xl bg-[#141418]/95 border border-white/10 shadow-2xl p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-white font-semibold">{guide.title}</h3>
          <button onClick={handleClose} aria-label="Close guide" className="p-1 rounded-full hover:bg-white/10 text-white/60">
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-white/60 text-sm mt-2 leading-relaxed">{guide.body}</p>
        <button onClick={handleClose} className="mt-4 w-full py-2.5 rounded-xl bg-white text-black text-sm font-medium hover:bg-white/90">Got it</button>
        <p className="text-white/30 text-[11px] text-center mt-2">Shown once — reappears only after an app update.</p>
      </div>
    </div>
  );
}
