"use client";

interface LogoProps {
  variant?: "full" | "icon" | "wordmark";
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_MAP = {
  sm: { icon: 24, word: "text-base" },
  md: { icon: 32, word: "text-xl" },
  lg: { icon: 48, word: "text-3xl" },
};

export default function Logo({ variant = "full", size = "md", className = "" }: LogoProps) {
  const s = SIZE_MAP[size];

  if (variant === "icon") {
    return (
      <img src="/logo.png" alt="Flopram" width={s.icon} height={s.icon}
        className="rounded-full object-cover bg-white p-0.5 ring-1 ring-white/25 shadow-[0_0_18px_-8px_rgba(47,123,255,0.8)]" />
    );
  }

  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      {variant !== "wordmark" && (
        <img src="/logo.png" alt="" width={s.icon} height={s.icon}
          className="rounded-full object-cover bg-white p-0.5 ring-1 ring-white/25 shadow-[0_0_18px_-8px_rgba(47,123,255,0.8)]" />
      )}
      <span className={`font-bold tracking-tight text-white ${s.word}`}>Flopram</span>
    </div>
  );
}
