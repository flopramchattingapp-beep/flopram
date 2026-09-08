"use client";

import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";

/**
 * Android system back button → in-app back navigation.
 * Without this, back exits the app because navigation is state-based
 * (single /chat route). No-op on web/desktop. The handler decides what
 * "back" means (close sheet → leave conversation).
 */
export function useHardwareBack(onBack?: () => void) {
  useEffect(() => {
    if (!onBack) return;
    let handle: { remove: () => Promise<void> } | null = null;
    let cancelled = false;
    (async () => {
      try {
        if (!Capacitor.isNativePlatform()) return;
        const { App } = await import("@capacitor/app");
        if (cancelled) return;
        handle = await App.addListener("backButton", () => {
          onBack();
        });
      } catch {
        // Web / missing plugin: system back is browser-controlled.
      }
    })();
    return () => {
      cancelled = true;
      if (handle) handle.remove().catch(() => {});
      handle = null;
    };
  }, [onBack]);
}
