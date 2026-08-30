"use client";

interface SettingsHeaderProps {
  title: string;
  onBack: () => void;
}

export default function SettingsHeader({ title, onBack }: SettingsHeaderProps) {
  return (
    <div className="px-4 py-3 border-b border-white/[0.06] bg-[#050508]/80 backdrop-blur-xl flex items-center gap-3">
      <button onClick={onBack} className="w-8 h-8 -ml-1 rounded-full bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-white/60 hover:text-white hover:bg-white/[0.08] active:scale-[0.96] transition-all" aria-label={`Back from ${title}`}>
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
      </button>
      <h2 className="text-[15px] font-semibold text-white">{title}</h2>
    </div>
  );
}
