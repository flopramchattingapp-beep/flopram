"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import { quietAuthError, getLastWorkingHost } from "@/lib/api";
import { version as APP_VERSION } from "../../package.json";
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

  useEffect(() => {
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
        router.replace("/chat");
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
            `app v${APP_VERSION} (${shell})`,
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
      router.replace("/chat");
    } catch (err: any) {
      setError(quietAuthError(err, "sign in"));
    } finally {
      setLoading(false);
    }
  };

  if (pendingTwoFactor) {
    return (
      <div className="h-full flex items-center justify-center bg-gray-950">
        <div className="w-full max-w-sm mx-4">
          <div className="text-center mb-8">
            <div className="flex justify-center mb-3">
              <Logo size="lg" />
            </div>
            <p className="text-gray-400 text-sm">Two-step verification</p>
            <p className="text-gray-500 text-xs mt-1">Enter the PIN for {pendingTwoFactor.email}</p>
          </div>
          <form onSubmit={handlePinSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">Verification PIN</label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                required
                autoFocus
                className="w-full px-4 py-2.5 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 transition-colors"
                placeholder="6-digit PIN"
              />
            </div>
            {error && <p className="text-red-400 text-sm">{error}</p>}
            <button
              type="submit"
              disabled={loading || pin.length !== 6}
              className="w-full py-2.5 bg-green-600 text-white rounded-lg font-medium hover:bg-green-500 transition-colors disabled:opacity-50"
            >
              {loading ? "Verifying..." : "Continue"}
            </button>
            <button
              type="button"
              onClick={() => setPendingTwoFactor(null)}
              className="w-full py-2.5 bg-gray-800 text-gray-300 rounded-lg font-medium hover:bg-gray-700 transition-colors"
            >
              Back
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (mode === "link") {
    return (
      <div className="h-full flex items-center justify-center bg-gray-950">
        <div className="w-full flex flex-col items-center">
          <LinkDevicePanel />
          <button
            type="button"
            onClick={() => setMode("signin")}
            className="mt-2 text-sm text-gray-400 hover:text-white transition-colors"
          >
            Back to sign in
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex items-center justify-center bg-gray-950">
      <div className="w-full max-w-sm mx-4">
        <div className="text-center mb-8">
          <div className="flex justify-center mb-3">
            <Logo size="lg" />
          </div>
          <p className="text-gray-400 text-sm">Sign in to your account</p>
        </div>
        <div className="flex gap-1 p-1 rounded-full bg-gray-800/60 border border-gray-700/50 w-fit mx-auto mb-6">
          <button
            type="button"
            onClick={() => setMode("signin")}
            className="px-4 py-1.5 rounded-full text-xs font-medium bg-green-600 text-white"
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => setMode("link")}
            className="px-4 py-1.5 rounded-full text-xs font-medium text-gray-400 hover:text-white transition-colors"
          >
            Link device
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full px-4 py-2.5 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 transition-colors"
              placeholder="you@example.com"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full px-4 py-2.5 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 transition-colors"
              placeholder="Password"
            />
          </div>
          {error && <p className="text-red-400 text-sm">{error}</p>}
          {error && diag && !showDiag && (
            <button
              type="button"
              onClick={() => setShowDiag(true)}
              className="text-gray-500 hover:text-gray-300 underline text-xs"
            >
              Details
            </button>
          )}
          {showDiag && diag && (
            <div className="mt-2 rounded-lg bg-gray-900 border border-gray-800 p-3">
              <pre className="text-[11px] text-gray-400 whitespace-pre-wrap break-all font-mono">{diag}</pre>
              <div className="flex gap-3 mt-2">
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(diag).catch(() => {})}
                  className="text-[11px] text-green-500 hover:text-green-400 font-medium"
                >
                  Copy
                </button>
                <button
                  type="button"
                  onClick={() => setShowDiag(false)}
                  className="text-[11px] text-gray-500 hover:text-gray-400"
                >
                  Hide
                </button>
              </div>
            </div>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-green-600 text-white rounded-lg font-medium hover:bg-green-500 transition-colors disabled:opacity-50"
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <p className="text-center text-sm text-gray-400 mt-6">
          Don&apos;t have an account?{" "}
          <Link href="/register" className="text-green-500 hover:text-green-400 font-medium">
            Sign up
          </Link>
        </p>
      </div>
    </div>
  );
}
