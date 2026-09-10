/**
 * Resolve a server-returned media path to a loadable URL on every platform.
 *
 * The API stores uploads as root-relative paths ("/uploads/<uuid>.jpg").
 * On flopram.vercel.app those resolve same-origin through the /uploads
 * rewrite, but inside Tauri (tauri://localhost / https://tauri.localhost)
 * and Capacitor (capacitor://localhost) shells a bare "/uploads/..." points
 * at the app bundle itself and every picture/avatar 404s.
 *
 * Host choice: Capacitor phones go through the Vercel proxy (proven
 * reachable from devices where direct Render connections fail); every
 * other shell uses Render directly (Vercel rewrites /uploads/* there too).
 */
const RENDER_HOST = "https://flopram.onrender.com";
const VERCEL_HOST = "https://flopram.vercel.app";

function isCapacitorRuntime(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as any;
  return !!w.Capacitor?.isNativePlatform?.();
}

export function resolveMediaUrl(url: string | null | undefined): string {
  if (!url) return "";
  if (
    url.startsWith("http://") ||
    url.startsWith("https://") ||
    url.startsWith("blob:") ||
    url.startsWith("data:")
  ) {
    return url;
  }
  const host = isCapacitorRuntime() ? VERCEL_HOST : RENDER_HOST;
  if (url.startsWith("/")) return `${host}${url}`;
  return `${host}/${url}`;
}
