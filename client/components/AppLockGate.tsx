"use client";

import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { authApi } from "@/lib/api";
import Logo from "./Logo";

export default function AppLockGate({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const [unlocked, setUnlocked] = useState(false);

  const requiresLock = !!user?.appLockEnabled;
  const alreadyUnlocked =
    typeof window !== "undefined" &&
    sessionStorage.getItem("applock_unlocked") === user?.id;

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email) return;
    setError("");
    setChecking(true);
    try {
      await authApi.verifyAppLock(user.email, pin);
      sessionStorage.setItem("applock_unlocked", user.id);
      setUnlocked(true);
    } catch (err: any) {
      setError(err.message || "Invalid PIN");
    } finally {
      setChecking(false);
    }
  };

  if (loading || (requiresLock && !alreadyUnlocked && !unlocked)) {
    return (
      <div className="fixed inset-0 z-[100] bg-gray-950 flex items-center justify-center">
        {loading ? (
          <div className="animate-spin w-8 h-8 border-2 border-green-500 border-t-transparent rounded-full" />
        ) : (
          <div className="w-full max-w-sm mx-4">
            <div className="text-center mb-8">
              <div className="flex justify-center mb-3">
                <Logo size="lg" />
              </div>
              <p className="text-gray-400 text-sm">Flopram is locked</p>
              <p className="text-gray-500 text-xs mt-1">{user?.email}</p>
            </div>
            <form onSubmit={handleUnlock} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">Enter your PIN</label>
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
                disabled={checking || pin.length !== 6}
                className="w-full py-2.5 bg-green-600 text-white rounded-lg font-medium hover:bg-green-500 transition-colors disabled:opacity-50"
              >
                {checking ? "Unlocking..." : "Unlock"}
              </button>
            </form>
          </div>
        )}
      </div>
    );
  }

  return <>{children}</>;
}