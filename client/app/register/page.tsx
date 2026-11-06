"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import { quietAuthError } from "@/lib/api";
import { useDeviceContext } from "@/context/DeviceContext";
import { version as APP_VERSION } from "../../package.json";
import Logo from "@/components/Logo";
import OnboardingWizard from "@/components/onboarding/OnboardingWizard";
import { isOnboardingComplete } from "@/lib/onboarding";

/** Cosmic auth shell: nebula, stars, wordmark, glass card. Scrolls on short screens. */
function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-full overflow-y-auto bg-transparent relative">
      <div className="absolute inset-0 pointer-events-none" aria-hidden>
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(110% 55% at 50% -10%, rgba(47,123,255,0.16), transparent 60%), radial-gradient(80% 45% at 85% 110%, rgba(139,92,246,0.12), transparent 60%), radial-gradient(60% 35% at 10% 100%, rgba(34,211,238,0.08), transparent 60%), linear-gradient(180deg, rgba(7,11,22,.86) 0%, rgba(4,6,13,.83) 55%, rgba(2,4,9,.78) 100%)",
          }}
        />
        <div
          className="absolute inset-0 opacity-40"
          style={{
            backgroundImage: "radial-gradient(rgba(255,255,255,0.5) 1px, transparent 1px)",
            backgroundSize: "26px 26px",
            maskImage: "linear-gradient(180deg, black 0%, transparent 55%)",
            WebkitMaskImage: "linear-gradient(180deg, black 0%, transparent 55%)",
          }}
        />
      </div>
      <div className="relative min-h-full flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-sm animate-rise">{children}</div>
      </div>
    </div>
  );
}

const inputCls =
  "w-full px-4 py-3 bg-white/[0.05] text-white rounded-2xl border border-white/10 focus:outline-none focus:border-cyan-300/50 focus:bg-white/[0.07] transition-colors placeholder:text-white/25 text-[15px]";
const labelCls = "block text-[13px] font-medium text-white/60 mb-1.5";

const STRENGTH = [
  { label: "Very weak", color: "bg-red-500", text: "text-red-300" },
  { label: "Weak", color: "bg-orange-500", text: "text-orange-300" },
  { label: "Fair", color: "bg-yellow-500", text: "text-yellow-300" },
  { label: "Good", color: "bg-lime-400", text: "text-lime-300" },
  { label: "Strong", color: "bg-emerald-400", text: "text-emerald-300" },
  { label: "Excellent", color: "bg-cyan-300", text: "text-cyan-200" },
];

export default function RegisterPage() {
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { register } = useAuth();
  const { isNative } = useDeviceContext();
  const router = useRouter();
  const [showOnboarding, setShowOnboarding] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await register(username, email, password, phone);
      // Native apps: run setup wizard before entering chat
      if (isNative && !isOnboardingComplete()) {
        setShowOnboarding(true);
      } else {
        router.replace("/chat");
      }
    } catch (err: any) {
      // Never auto-retry registration: the first attempt may have created
      // the account server-side while the response was lost.
      setError(quietAuthError(err, "create account"));
    } finally {
      setLoading(false);
    }
  };

  if (showOnboarding) {
    return <OnboardingWizard onDone={() => router.replace("/chat")} />;
  }

  let score = 0;
  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;
  const meta = STRENGTH[score];

  return (
    <AuthShell>
      <div className="text-center mb-7">
        <div className="flex justify-center mb-4">
          <Logo size="lg" />
        </div>
        <h1 className="text-white text-[26px] font-bold tracking-tight">Create your account</h1>
        <p className="text-cyan-200/90 text-sm mt-0.5">Chat that respects you.</p>
      </div>
      <form onSubmit={handleSubmit} className="rounded-[28px] border border-white/10 bg-white/[0.03] backdrop-blur-2xl p-6 space-y-4 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)]">
        <div>
          <label className={labelCls} htmlFor="reg-username">Username</label>
          <input
            id="reg-username"
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
            minLength={3}
            autoComplete="username"
            className={inputCls}
            placeholder="alice"
          />
        </div>
        <div>
          <label className={labelCls} htmlFor="reg-email">Email</label>
          <input
            id="reg-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
            className={inputCls}
            placeholder="you@example.com"
          />
        </div>
        <div>
          <label className={labelCls} htmlFor="reg-phone">Phone <span className="text-white/30">(optional)</span></label>
          <input
            id="reg-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            inputMode="tel"
            autoComplete="tel"
            className={inputCls}
            placeholder="+1 555 123 4567"
          />
        </div>
        <div>
          <label className={labelCls} htmlFor="reg-password">Password</label>
          <input
            id="reg-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
            autoComplete="new-password"
            className={inputCls}
            placeholder="Password"
          />
          {password && (
            <div className="mt-2" aria-live="polite">
              <div className="flex gap-1">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className={`h-1 flex-1 rounded-full ${i < score ? meta.color : "bg-white/10"}`} />
                ))}
              </div>
              <p className={`text-[11px] mt-1 ${meta.text}`}>{meta.label}{score < 3 ? " — add length, caps, numbers & symbols" : ""}</p>
            </div>
          )}
        </div>
        {error && <p className="text-rose-300 text-sm" role="alert">{error}</p>}
        <button
          type="submit"
          disabled={loading}
          className="w-full py-3.5 bg-gradient-to-r from-[#2f7bff] to-[#0ea5e9] text-white rounded-full font-semibold hover:brightness-110 active:scale-[0.99] transition-all disabled:opacity-50 shadow-[0_14px_36px_-10px_rgba(47,123,255,0.65)]"
        >
          {loading ? "Creating account..." : "Create account"}
        </button>
      </form>
      <p className="text-center text-sm text-white/45 mt-6">
        Already have an account?{" "}
        <Link href="/login" className="text-cyan-300 hover:text-white font-semibold">
          Sign in
        </Link>
      </p>
      <p className="text-center text-white/20 text-[11px] font-mono mt-5">Flopram v{APP_VERSION}</p>
    </AuthShell>
  );
}
