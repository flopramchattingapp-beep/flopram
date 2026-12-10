"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import { launchApi, quietAuthError, getLastWorkingHost } from "@/lib/api";
import packageJson from "../../package.json";
import Logo from "@/components/Logo";
import LinkDevicePanel from "@/components/LinkDevicePanel";

function webviewInfo(): string {
  try {
    // Client Hints survive UA overriding (our UA is just "Flopram/x.y.z").
    const brands = (navigator as any)?.userAgentData?.brands;
    if (Array.isArray(brands) && brands.length) {
      const c = brands.find((b: any) => /chromium/i.test(b.brand)) || brands[0];
      return `engine ${c.brand} ${c.version}`;
    }
    const ua = typeof navigator !== "undefined" ? navigator.userAgent : "unknown";
    const m = ua.match(/Chrome\/(\d+)/);
    return m ? `WebView Chrome ${m[1]}` : ua.slice(0, 60);
  } catch {
    return "unknown";
  }
}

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
const primaryBtn =
  "w-full py-3.5 bg-gradient-to-r from-[#2f7bff] to-[#0ea5e9] text-white rounded-full font-semibold hover:brightness-110 active:scale-[0.99] transition-all disabled:opacity-50 shadow-[0_14px_36px_-10px_rgba(47,123,255,0.65)]";

export default function LoginPage() {
  const [mode, setMode] = useState<"signin" | "link">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [pendingTwoFactor, setPendingTwoFactor] = useState<{ userId: string; email: string } | null>(null);
  const [diag, setDiag] = useState<string | null>(null);
  const [showDiag, setShowDiag] = useState(false);
  const { login, completeTwoFactor } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const safeNextPath = (() => {
    const requested = searchParams.get("next");
    return requested && requested.startsWith("/") && !requested.startsWith("//")
      ? requested
      : "/chat";
  })();

  useEffect(() => {
    // Welcome flow deep link: /login?mode=link opens the companion panel.
    if (searchParams.get("mode") === "link") {
      setMode("link");
    }
    const ssoToken = searchParams.get("sso_token");
    if (ssoToken) {
      localStorage.setItem("token", ssoToken);
      fetch("/api/auth/me", { headers: { Authorization: `Bearer ${ssoToken}` } })
        .then((r) => r.json())
        .then((user) => {
          if (user?.id) localStorage.setItem("user", JSON.stringify(user));
          router.replace("/chat");
        })
        .catch(() => router.replace("/chat"));
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      // Retries network blips silently in the background (see useAuth).
      const result = await login(email, password);
      if (result && result.requiresTwoFactor) {
        setPendingTwoFactor({ userId: result.userId, email: result.email });
      } else {
        const inviteCode = searchParams.get("invite")?.trim();
        if (inviteCode) await launchApi.redeemInvite(inviteCode).catch(() => null);
        router.replace(safeNextPath);
      }
    } catch (err: any) {
      setError(quietAuthError(err, "sign in"));
      // Self-reporting diagnostics: if it still fails, the user can paste
      // this to support instead of guessing (app version, engine, error).
      try {
        const w = window as any;
        const shell = w.Capacitor?.isNativePlatform?.() ? "android-app" : w.__TAURI__ ? "desktop-app" : "web";
        setDiag(
          [
            `app v${packageJson.version} (${shell})`,
            webviewInfo(),
            `online: ${typeof navigator !== "undefined" ? navigator.onLine : "?"}`,
            `route: ${getLastWorkingHost() || "none reached"}`,
            `error: ${String(err?.message || err).slice(0, 160)}`,
            new Date().toISOString(),
          ].join("\n")
        );
      } catch {
        setDiag(null);
      }
    } finally {
      setLoading(false);
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingTwoFactor) return;
    setError("");
    setLoading(true);
    try {
      await completeTwoFactor(pendingTwoFactor.userId, pin);
      const inviteCode = searchParams.get("invite")?.trim();
      if (inviteCode) await launchApi.redeemInvite(inviteCode).catch(() => null);
      router.replace(searchParams.get("next") || "/chat");
    } catch (err: any) {
      setError(quietAuthError(err, "sign in"));
    } finally {
      setLoading(false);
    }
  };

  if (pendingTwoFactor) {
    return (
      <AuthShell>
        <div className="text-center mb-7">
          <div className="flex justify-center mb-4">
            <Logo size="lg" />
          </div>
          <p className="text-white font-semibold">Two-step verification</p>
          <p className="text-white/40 text-[13px] mt-1">Enter the PIN for {pendingTwoFactor.email}</p>
        </div>
        <form onSubmit={handlePinSubmit} className="rounded-[28px] border border-white/10 bg-white/[0.03] backdrop-blur-2xl p-6 space-y-4">
          <div>
            <label className={labelCls}>Verification PIN</label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
              required
              autoFocus
              className={`${inputCls} text-center tracking-[0.4em] font-mono`}
              placeholder="••••••"
            />
          </div>
          {error && <p className="text-rose-300 text-sm" role="alert">{error}</p>}
          <button
            type="submit"
            disabled={loading || pin.length !== 6}
            className={primaryBtn}
          >
            {loading ? "Verifying..." : "Continue"}
          </button>
          <button
            type="button"
            onClick={() => setPendingTwoFactor(null)}
            className="w-full py-3 bg-white/[0.06] border border-white/10 text-white/70 rounded-full font-medium hover:bg-white/10 hover:text-white transition-colors"
          >
            Back
          </button>
        </form>
      </AuthShell>
    );
  }

  if (mode === "link") {
    return (
      <AuthShell>
        <div className="flex flex-col items-center">
          <LinkDevicePanel />
          <button
            type="button"
            onClick={() => setMode("signin")}
            className="mt-3 text-sm text-white/50 hover:text-white transition-colors"
          >
            Back to sign in
          </button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <div className="text-center mb-7">
        <div className="flex justify-center mb-4">
          <Logo size="lg" />
        </div>
        <h1 className="text-white text-[26px] font-bold tracking-tight">FLOPRAM</h1>
        <p className="text-cyan-200/90 text-sm mt-0.5">Chat that respects you.</p>
        <p className="text-white/30 text-[10px] font-semibold tracking-[0.3em] mt-3">
          PRIVATE&nbsp;&nbsp;·&nbsp;&nbsp;SECURE&nbsp;&nbsp;·&nbsp;&nbsp;POWERFUL
        </p>
      </div>
      <div className="rounded-[28px] border border-white/10 bg-white/[0.03] backdrop-blur-2xl p-6 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)]">
        <div className="flex gap-1 p-1 rounded-full bg-white/[0.04] border border-white/[0.07] w-fit mx-auto mb-6">
          <button
            type="button"
            onClick={() => setMode("signin")}
            className="px-5 py-2 rounded-full text-xs font-semibold bg-gradient-to-r from-[#2f7bff] to-[#0ea5e9] text-white"
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => setMode("link")}
            className="px-5 py-2 rounded-full text-xs font-semibold text-white/50 hover:text-white transition-colors"
          >
            Link device
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className={labelCls} htmlFor="login-email">Email</label>
            <input
              id="login-email"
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
            <label className={labelCls} htmlFor="login-password">Password</label>
            <input
              id="login-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              className={inputCls}
              placeholder="Password"
            />
          </div>
          {error && <p className="text-rose-300 text-sm" role="alert">{error}</p>}
          {error && diag && !showDiag && (
            <button
              type="button"
              onClick={() => setShowDiag(true)}
              className="text-white/40 hover:text-white/70 underline text-xs"
            >
              Details
            </button>
          )}
          {showDiag && diag && (
            <div className="rounded-2xl bg-black/40 border border-white/10 p-3">
              <pre className="text-[11px] text-white/50 whitespace-pre-wrap break-all font-mono">{diag}</pre>
              <div className="flex gap-4 mt-2">
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(diag).catch(() => {})}
                  className="text-[11px] text-cyan-300 hover:text-white font-medium"
                >
                  Copy
                </button>
                <button
                  type="button"
                  onClick={() => setShowDiag(false)}
                  className="text-[11px] text-white/40 hover:text-white/70"
                >
                  Hide
                </button>
              </div>
            </div>
          )}
          <button
            type="submit"
            disabled={loading}
            className={primaryBtn}
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <p className="text-center text-sm text-white/45 mt-6">
          Don&apos;t have an account?{" "}
          <Link href="/register" className="text-cyan-300 hover:text-white font-semibold">
            Sign up
          </Link>
        </p>
      </div>
      <p className="text-center text-white/20 text-[11px] font-mono mt-5">Flopram v{packageJson.version}</p>
    </AuthShell>
  );
}
