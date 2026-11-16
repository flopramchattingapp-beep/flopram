/**
 * Single source of truth for allowed CORS origins (REST + Socket.IO).
 *
 * Native shells:
 *  - Tauri serves from tauri://localhost (custom protocol) or
 *    http(s)://tauri.localhost (localhost server mode).
 *  - Capacitor/CapacitorJS uses capacitor://localhost on iOS and — the one
 *    this module exists to fix — **https://localhost on Android**, where the
 *    WebView hosts the bundled web assets. The previous regex only matched
 *    tauri.localhost, so every fetch/socket from the Android APK was CORS
 *    rejected and died with "Failed to fetch".
 *  - Older Ionic shells use ionic://localhost.
 *
 * LAN tunnels (dev phones, Cloudflare quick tunnels) are dev-only: in
 * production every client is the Vercel app or a native shell.
 */

/** Explicitly allowed web origins (CLIENT_URL + the deployed Vercel app). */
export function staticAllowedOrigins(clientUrl?: string): string[] {
  return [
    clientUrl || "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:3000",
    "https://flopram.vercel.app",
  ];
}

/** Native shell origins, incl. Capacitor's Android WebView (https://localhost). */
const NATIVE_ORIGIN_RE = /^(tauri|capacitor|ionic|asset):\/\/|^https?:\/\/(tauri\.)?localhost(:\d+)?$/;

/** Dev-only LAN/tunnel origins. Never matches in production. */
function devOriginAllowed(origin: string): boolean {
  if (process.env.NODE_ENV === "production") return false;
  return /^(http:\/\/192\.168\.\d+\.\d+:\d+|https:\/\/[a-z0-9-]+\.trycloudflare\.com)$/.test(origin);
}

/** Returns true when the given request Origin may call the API. */
export function isAllowedOrigin(origin: string | undefined, clientUrl?: string): boolean {
  if (!origin) return true; // non-browser clients (curl, native HTTP)
  if (staticAllowedOrigins(clientUrl).includes(origin)) return true;
  if (NATIVE_ORIGIN_RE.test(origin)) return true;
  return devOriginAllowed(origin);
}
