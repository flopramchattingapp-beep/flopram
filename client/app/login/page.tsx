"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import Logo from "@/components/Logo";

const GoogleIcon = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4 flex-shrink-0">
    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.57 5.57 0 01-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A11.99 11.99 0 0012 24z" />
    <path fill="#FBBC05" d="M5.27 14.28A7.2 7.2 0 014.89 12c0-.79.14-1.56.38-2.28V6.63H1.29a12 12 0 000 10.74l3.98-3.09z" />
    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42A11.98 11.98 0 0012 0 11.99 11.99 0 001.29 6.63l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z" />
  </svg>
);

const GitHubIcon = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4 flex-shrink-0" fill="#ffffff">
    <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55 0-.27-.01-1.17-.02-2.12-3.2.7-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.75 2.69 1.25 3.34.95.1-.74.4-1.25.72-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 015.79 0c2.21-1.49 3.18-1.18 3.18-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.38-5.25 5.66.41.36.78 1.06.78 2.14 0 1.55-.01 2.79-.01 3.17 0 .31.21.67.8.55A12.01 12.01 0 0023.5 12C23.5 5.65 18.35.5 12 .5z" />
  </svg>
);

const DiscordIcon = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4 flex-shrink-0" fill="#5865F2">
    <path d="M20.32 4.37a19.8 19.8 0 00-4.93-1.51 13.78 13.78 0 00-.64 1.28 18.27 18.27 0 00-5.5 0 12.64 12.64 0 00-.64-1.28h-.05A19.74 19.74 0 003.64 4.4 20.15 20.15 0 00.11 18.06a19.9 19.9 0 006.07 3.03c.49-.66.92-1.37 1.29-2.1a12.83 12.83 0 01-2.03-.97c.17-.12.34-.25.5-.38a14.2 14.2 0 0012.1 0c.17.13.33.26.5.38-.65.38-1.33.71-2.04.97.37.74.8 1.44 1.29 2.1a19.84 19.84 0 006.07-3.03 20.1 20.1 0 00-3.54-13.69zM8.02 15.33c-1.18 0-2.16-1.08-2.16-2.42s.95-2.43 2.16-2.43c1.21 0 2.18 1.1 2.16 2.43 0 1.34-.95 2.42-2.16 2.42zm7.97 0c-1.18 0-2.15-1.08-2.15-2.42s.95-2.43 2.15-2.43c1.22 0 2.18 1.1 2.16 2.43 0 1.34-.94 2.42-2.16 2.42z" />
  </svg>
);

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [pendingTwoFactor, setPendingTwoFactor] = useState<{ userId: string; email: string } | null>(null);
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

  const handleSocial = async (provider: string) => {
    setError("");
    try {
      const res = await fetch(`/api/auth/oauth/${provider}`);
      const data = await res.json();
      if (data.configured && data.authUrl) {
        window.location.href = data.authUrl;
      } else {
        setError(data.hint || `${provider} login is not configured yet.`);
      }
    } catch {
      setError(`${provider} login unavailable.`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await login(email, password);
      if (result && result.requiresTwoFactor) {
        setPendingTwoFactor({ userId: result.userId, email: result.email });
      } else {
        router.replace("/chat");
      }
    } catch (err: any) {
      setError(err.message);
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
      setError(err.message);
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

  return (
    <div className="h-full flex items-center justify-center bg-gray-950">
      <div className="w-full max-w-sm mx-4">
        <div className="text-center mb-8">
          <div className="flex justify-center mb-3">
            <Logo size="lg" />
          </div>
          <p className="text-gray-400 text-sm">Sign in to your account</p>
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
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-green-600 text-white rounded-lg font-medium hover:bg-green-500 transition-colors disabled:opacity-50"
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <div className="flex items-center gap-3 my-5">
          <div className="h-px flex-1 bg-gray-800" />
          <span className="text-gray-600 text-xs">or</span>
          <div className="h-px flex-1 bg-gray-800" />
        </div>
        <div className="space-y-2">
          {[
            { id: "google", label: "Continue with Google", Icon: GoogleIcon },
            { id: "github", label: "Continue with GitHub", Icon: GitHubIcon },
            { id: "discord", label: "Continue with Discord", Icon: DiscordIcon },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => handleSocial(id)}
              className="w-full py-2.5 bg-gray-800/70 text-white rounded-lg text-sm font-medium border border-gray-700 hover:bg-gray-700 transition-colors flex items-center justify-center gap-3"
            >
              <Icon />
              {label}
            </button>
          ))}
        </div>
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
