"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import { friendlyAuthErrorAsync } from "@/lib/api";
import { useDeviceContext } from "@/context/DeviceContext";
import Logo from "@/components/Logo";
import OnboardingWizard from "@/components/onboarding/OnboardingWizard";
import { isOnboardingComplete } from "@/lib/onboarding";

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
      // the account server-side while the response was lost. If so, the
      // user just signs in — say so explicitly.
      setError("Checking connection…");
      const msg = await friendlyAuthErrorAsync(err);
      setError(
        /waking up|unreachable|offline/i.test(msg)
          ? `${msg} If you just tried signing up, your account may already exist — try Sign in.`
          : msg
      );
    } finally {
      setLoading(false);
    }
  };

  if (showOnboarding) {
    return <OnboardingWizard onDone={() => router.replace("/chat")} />;
  }

  return (
    <div className="h-full flex items-center justify-center bg-gray-950">
      <div className="w-full max-w-sm mx-4">
        <div className="text-center mb-8">
          <div className="flex justify-center mb-3">
            <Logo size="lg" />
          </div>
          <p className="text-gray-400 text-sm">Create your account</p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Username</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              minLength={3}
              className="w-full px-4 py-2.5 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 transition-colors"
              placeholder="alice"
            />
          </div>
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
            <label className="block text-sm font-medium text-gray-300 mb-1">Phone (optional)</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              inputMode="tel"
              autoComplete="tel"
              className="w-full px-4 py-2.5 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 transition-colors"
              placeholder="+1 555 123 4567"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              className="w-full px-4 py-2.5 bg-gray-800 text-white rounded-lg border border-gray-700 focus:outline-none focus:border-green-500 transition-colors"
              placeholder="Password"
            />
            {password && (() => {
              let score = 0;
              if (password.length >= 8) score++;
              if (password.length >= 12) score++;
              if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
              if (/\d/.test(password)) score++;
              if (/[^A-Za-z0-9]/.test(password)) score++;
              const meta = [
                { label: "Very weak", color: "bg-red-500", text: "text-red-400" },
                { label: "Weak", color: "bg-orange-500", text: "text-orange-400" },
                { label: "Fair", color: "bg-yellow-500", text: "text-yellow-400" },
                { label: "Good", color: "bg-lime-500", text: "text-lime-400" },
                { label: "Strong", color: "bg-green-500", text: "text-green-400" },
                { label: "Excellent", color: "bg-emerald-400", text: "text-emerald-300" },
              ][score];
              return (
                <div className="mt-2">
                  <div className="flex gap-1">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <div key={i} className={`h-1 flex-1 rounded-full ${i < score ? meta.color : "bg-gray-700"}`} />
                    ))}
                  </div>
                  <p className={`text-[11px] mt-1 ${meta.text}`}>{meta.label}{score < 3 ? " — add length, caps, numbers & symbols" : ""}</p>
                </div>
              );
            })()}
          </div>
          {error && <p className="text-red-400 text-sm">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-green-600 text-white rounded-lg font-medium hover:bg-green-500 transition-colors disabled:opacity-50"
          >
            {loading ? "Creating account..." : "Create account"}
          </button>
        </form>
        <p className="text-center text-sm text-gray-400 mt-6">
          Already have an account?{" "}
          <Link href="/login" className="text-green-500 hover:text-green-400 font-medium">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
