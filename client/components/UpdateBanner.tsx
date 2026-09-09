"use client";

import { useEffect, useState } from "react";
import { Download, X, RefreshCw } from "lucide-react";
import { useDeviceContext } from "@/context/DeviceContext";

// Inlined at build time, so every bundle (web, Tauri, APK) compares against
// its own real version. A hardcoded constant went stale and nagged users
// who were already up to date.
import { version as INSTALLED_VERSION } from "../../package.json";
const UPDATER_URL = "https://flopram.vercel.app/updater.json";

function isNewer(latest: string, current: string): boolean {
  const a = latest.split(".").map((n) => parseInt(n, 10) || 0);
  const b = current.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((a[i] || 0) > (b[i] || 0)) return true;
    if ((a[i] || 0) < (b[i] || 0)) return false;
  }
  return false;
}

/**
 * Web + APK update banner: polls the public updater.json. For Tauri
 * desktop the native updater handles it; this banner covers web/PWA
 * and side-loaded APKs that otherwise would never know about a new tag.
 */
export default function UpdateBanner() {
  const { isTauri } = useDeviceContext();
  const [latest, setLatest] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (isTauri) return;
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch(UPDATER_URL, { cache: "no-store" });
        if (!r.ok) return;
        const j = await r.json();
        if (!cancelled && j?.version && isNewer(j.version, INSTALLED_VERSION)) {
          setLatest(j.version);
        }
      } catch {}
    })();
    return () => { cancelled = true; };
  }, [isTauri]);

  if (isTauri || !latest || dismissed) return null;

  const isWeb = typeof window !== "undefined" && !((window as any).Capacitor?.isNativePlatform?.());
  return (
    <div className="fixed top-0 inset-x-0 z-[70] flex items-center gap-3 px-4 py-2.5 bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-sm safe-area-top">
      <RefreshCw className="w-4 h-4 animate-spin flex-shrink-0" />
      <span className="flex-1 min-w-0">
        Update available: <span className="font-semibold">v{latest}</span> — {isWeb ? "refresh to get it" : "download the new APK"}
      </span>
      {isWeb ? (
        <button
          onClick={() => window.location.reload()}
          className="px-3 py-1 rounded-full bg-white text-violet-700 text-xs font-semibold hover:bg-white/90"
        >
          Refresh
        </button>
      ) : (
        <a
          href="/download"
          className="px-3 py-1 rounded-full bg-white text-violet-700 text-xs font-semibold hover:bg-white/90"
        >
          <span className="inline-flex items-center gap-1"><Download className="w-3.5 h-3.5" /> Download</span>
        </a>
      )}
      <button onClick={() => setDismissed(true)} aria-label="Dismiss update banner" className="p-1 rounded-full hover:bg-white/15">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
