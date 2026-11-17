"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MonitorSmartphone, Sparkles } from "lucide-react";
import FlopramBuddy from "@/components/welcome/FlopramBuddy";
import { version as APP_VERSION } from "../../package.json";

/**
 * Reads the signed-in user's account-anniversary date (real data) so the
 * buddy can celebrate it. Reopening the app with a token goes to /chat,
 * so this only matters right after logout on this page.
 */
function readBirthday(): string | null {
  try {
    const u = JSON.parse(localStorage.getItem("user") || "null");
    return u?.createdAt || null;
  } catch {
    return null;
  }
}

/**
 * Welcome flow (APK first-run):
 *   Step 1 — the interactive Flopram buddy + one big Start button.
 *   Step 2 — Create account / I already have an account (+ companion link).
 *
 * Signed-in users never see this: a saved token means the user reopens
 * straight into /chat (the reopen-to-welcome bug). /chat redirects here
 * only when there is no session.
 */

const NEBULA: React.CSSProperties = {
  background:
    "radial-gradient(110% 55% at 50% -10%, rgba(47,123,255,0.18), transparent 60%), radial-gradient(80% 45% at 85% 110%, rgba(139,92,246,0.14), transparent 60%), radial-gradient(60% 35% at 10% 100%, rgba(34,211,238,0.10), transparent 60%), linear-gradient(180deg, #070b16 0%, #04060d 55%, #020409 100%)",
};

const STARFIELD: React.CSSProperties = {
  backgroundImage: "radial-gradient(rgba(255,255,255,0.5) 1px, transparent 1px)",
  backgroundSize: "26px 26px",
  maskImage: "linear-gradient(180deg, black 0%, transparent 60%)",
  WebkitMaskImage: "linear-gradient(180deg, black 0%, transparent 60%)",
};

/** Glossy hardware-key style button, per the mascot's keycap reference. */
function StartKey({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative w-56 py-5 rounded-[26px] active:translate-y-[3px] active:shadow-none transition-all duration-100 focus:outline-none"
      style={{
        background: "linear-gradient(180deg, #2b3040 0%, #171b26 55%, #0d1017 100%)",
        boxShadow:
          "inset 0 2px 3px rgba(255,255,255,0.16), inset 0 -6px 14px rgba(0,0,0,0.55), 0 10px 26px -6px rgba(0,0,0,0.75)",
      }}
    >
      {/* check glyph, echoing the reference keycap */}
      <svg viewBox="0 0 24 24" className="w-7 h-7 mx-auto text-white/80" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 13l5 5L20 7" />
      </svg>
      <span className="block mt-2 text-[15px] font-semibold tracking-wide text-white/90 group-hover:text-white">
        {label}
      </span>
      {/* top sheen */}
      <span
        aria-hidden
        className="absolute inset-x-8 top-1.5 h-[3px] rounded-full bg-white/20"
      />
    </button>
  );
}

export default function WelcomePage() {
  const router = useRouter();
  const [step, setStep] = useState<"intro" | "choose">("intro");
  const [ready, setReady] = useState(false);
  const [birthday, setBirthday] = useState<string | null>(null);

  useEffect(() => {
    // Reopening the app with a saved session must resume straight into the
    // app, not re-onboard (the reopen-to-welcome bug).
    if (typeof window !== "undefined" && localStorage.getItem("token")) {
      router.replace("/chat");
      return;
    }
    setBirthday(readBirthday());
    setReady(true);
  }, [router]);

  if (!ready) {
    return <div className="fixed inset-0" style={NEBULA} />;
  }

  return (
    <div className="fixed inset-0 overflow-hidden" style={NEBULA}>
      <div className="absolute inset-0 opacity-40 pointer-events-none" style={STARFIELD} aria-hidden />

      <div className="relative h-full flex flex-col items-center justify-center px-6 safe-area-top safe-area-bottom overflow-y-auto">
        {step === "intro" ? (
          <div className="flex flex-col items-center animate-rise">
            <FlopramBuddy size={230} birthday={birthday} />
            <h1 className="mt-4 text-white text-[34px] font-bold tracking-tight">Flopram</h1>
            <p className="text-cyan-200/80 text-[15px] mt-1 text-center">
              Chat that respects you.
            </p>
            <p className="text-white/30 text-[10px] font-semibold tracking-[0.3em] mt-3 mb-2">
              PRIVATE&nbsp;&nbsp;·&nbsp;&nbsp;SECURE&nbsp;&nbsp;·&nbsp;&nbsp;POWERFUL
            </p>
            <div className="mt-6">
              <StartKey onClick={() => setStep("choose")} label="Start" />
            </div>
            <p className="text-white/20 text-[11px] font-mono mt-8">Flopram v{APP_VERSION}</p>
          </div>
        ) : (
          <div className="w-full max-w-sm flex flex-col items-center animate-rise">
            <div className="scale-75 -mb-6 pointer-events-none">
              <FlopramBuddy size={180} birthday={birthday} />
            </div>
            <h2 className="mt-4 text-white text-[22px] font-bold tracking-tight text-center">
              How do you want to use Flopram?
            </h2>

            <div className="w-full mt-7 space-y-3">
              <Link
                href="/register"
                className="block w-full py-4 rounded-2xl text-center font-semibold text-white bg-gradient-to-r from-[#2f7bff] to-[#0ea5e9] shadow-[0_14px_36px_-10px_rgba(47,123,255,0.65)] active:scale-[0.99] transition-transform"
              >
                Create an account
              </Link>
              <Link
                href="/login"
                className="block w-full py-4 rounded-2xl text-center font-semibold text-white/85 bg-white/[0.05] border border-white/10 hover:bg-white/[0.09] hover:text-white active:scale-[0.99] transition-all"
              >
                I already have an account
              </Link>
            </div>

            <button
              type="button"
              onClick={() => router.push("/login?mode=link")}
              className="mt-7 flex items-center gap-2 text-[13px] text-white/45 hover:text-white/80 transition-colors"
            >
              <MonitorSmartphone className="w-4 h-4" />
              Link as a companion device
            </button>

            <button
              type="button"
              onClick={() => setStep("intro")}
              className="mt-5 text-[13px] text-white/30 hover:text-white/60 transition-colors"
            >
              Back
            </button>
          </div>
        )}
      </div>

      {/* subtle brand sparkle in the corner */}
      <Sparkles className="absolute bottom-6 right-6 w-4 h-4 text-white/10" aria-hidden />
    </div>
  );
}
