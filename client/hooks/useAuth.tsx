"use client";

import { useState, useEffect, createContext, useContext } from "react";
import { User } from "@/lib/types";
import { authApi } from "@/lib/api";
import { disconnectSocket } from "@/lib/socket";
import { resolveMediaUrl } from "@/lib/media";
import { clearCachedUser } from "@/lib/offlineCache";

// Server stores avatars as root-relative "/uploads/..." paths, which 404
// inside Tauri/Capacitor shells. Normalize once here so every consumer of
// useAuth().user gets a loadable URL on all platforms.
function withResolvedAvatar(u: User | null): User | null {
  if (!u) return u;
  if (u.avatar && u.avatar.startsWith("/")) {
    return { ...u, avatar: resolveMediaUrl(u.avatar) };
  }
  return u;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string, onRetry?: (attempt: number) => void) => Promise<void | { requiresTwoFactor: boolean; userId: string; email: string }>;
  register: (username: string, email: string, password: string, phone?: string) => Promise<void>;
  logout: () => void;
  updateUser: (user: User) => void;
  completeTwoFactor: (userId: string, pin: string) => Promise<void>;
  linkDevice: (token: string, user: User) => void;
}

async function syncAuthenticatedProfile(fallback: User): Promise<User> {
  try {
    const profile = await authApi.me();
    if (profile?.id === fallback.id) return withResolvedAvatar(profile)!;
    throw new Error("Profile sync returned a different account.");
  } catch (error) {
    console.warn("Could not refresh the signed-in profile; using the account details returned by sign-in.", error);
    return withResolvedAvatar(fallback)!;
  }
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const storedToken = localStorage.getItem("token");
    const storedUser = localStorage.getItem("user");
    if (storedToken && storedUser) {
      setToken(storedToken);
      try {
        setUser(withResolvedAvatar(JSON.parse(storedUser)));
      } catch {
        setUser(null);
      }
      // Only an explicit 401 (bad/expired token) signs out. Transient
      // network failures keep the saved session so a passing offline
      // moment never dumps the user to the sign-in screen.
      authApi.me().then((u) => setUser(withResolvedAvatar(u))).catch((e: any) => {
        if (e?.message === "Unauthorized") logout();
      });
    }
    setLoading(false);
  }, []);

  const login = async (email: string, password: string, onRetry?: (attempt: number) => void) => {
    // Retry network-level failures (sleeping free server, waking radio):
    // login creates no strict server state, so retrying is safe. Never
    // retry on server-answered errors (wrong password etc.).
    let lastErr: any = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const data = await authApi.login({ email, password });
        if (data.requiresTwoFactor) {
          return { requiresTwoFactor: true, userId: data.userId, email: data.email };
        }
        setToken(data.token);
        localStorage.setItem("token", data.token);
        const profile = await syncAuthenticatedProfile(data.user);
        setUser(profile);
        localStorage.setItem("user", JSON.stringify(profile));
        return undefined;
      } catch (err: any) {
        lastErr = err;
        const networkish =
          err instanceof TypeError ||
          /failed to fetch|networkerror|network request failed|unable to resolve host|no address associated|timeout|timed out|abort|load failed/i.test(String(err?.message || ""));
        if (!networkish || attempt === 3) throw err;
        onRetry?.(attempt);
        await new Promise((r) => setTimeout(r, 3500));
      }
    }
    throw lastErr;
  };

  const completeTwoFactor = async (userId: string, pin: string) => {
    const data = await authApi.verifyTwoFactor(userId, pin);
    setToken(data.token);
    localStorage.setItem("token", data.token);
    const profile = await syncAuthenticatedProfile(data.user);
    setUser(profile);
    localStorage.setItem("user", JSON.stringify(profile));
  };

  const register = async (username: string, email: string, password: string, phone?: string) => {
    const data = await authApi.register({ username, email, password, phone });
    setUser(withResolvedAvatar(data.user));
    setToken(data.token);
    localStorage.setItem("token", data.token);
    localStorage.setItem("user", JSON.stringify(data.user));
  };

  const logout = () => {
    // Drop the socket too: it was authenticated with this token, and the
    // getSocket() singleton would otherwise keep sending as the old user
    // after the next login (stale-auth message failures).
    try { disconnectSocket(); } catch {}
    // Remove this user's offline read cache (shared-device privacy).
    clearCachedUser(user?.id);
    setUser(null);
    setToken(null);
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    window.location.href = "/login";
  };

  const updateUser = (updated: User) => {
    setUser(withResolvedAvatar(updated));
    localStorage.setItem("user", JSON.stringify(updated));
  };

  const linkDevice = (token: string, linkedUser: User) => {
    setUser(withResolvedAvatar(linkedUser));
    setToken(token);
    localStorage.setItem("token", token);
    localStorage.setItem("user", JSON.stringify(linkedUser));
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, login, register, logout, updateUser, completeTwoFactor, linkDevice }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
};
