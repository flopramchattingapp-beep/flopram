"use client";

/**
 * Maps low-level fetch failures to human, actionable copy.
 *
 * Browser network errors leak raw jargon ("Failed to fetch") into the UI —
 * which is exactly what the Android screenshots showed inside buttons.
 * Network-level failures get an offline-aware message; everything else
 * falls back to the server's error or a neutral default.
 */

const NETWORK_RE = /failed to fetch|networkerror|network request failed|unable to resolve host|no address associated|name or service not known|load failed|timeout|timed out|abort/i;

export function isNetworkError(err: unknown): boolean {
  const msg = String((err as any)?.message || (err as any)?.name || err || "");
  return NETWORK_RE.test(msg);
}

export function friendlyError(err: unknown, fallback = "Something went wrong. Try again."): string {
  const anyErr = err as any;
  const raw = String(anyErr?.message || anyErr?.name || err || "");
  if (isNetworkError(anyErr)) {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return "You're offline — try again once you're connected.";
    }
    return "Can't reach Flopram right now. Check your connection and retry.";
  }
  return raw || fallback;
}
