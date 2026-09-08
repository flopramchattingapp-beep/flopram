/**
 * Resolve a server-returned media path to a loadable URL on every platform.
 *
 * The API stores uploads as root-relative paths ("/uploads/<uuid>.jpg").
 * On flopram.vercel.app those resolve same-origin through the /uploads
 * rewrite, but inside Tauri (tauri://localhost / https://tauri.localhost)
 * and Capacitor (capacitor://localhost) shells a bare "/uploads/..." points
 * at the app bundle itself and every picture/avatar 404s. Prefixing the
 * Render host fixes all shells, and is equally valid on web.
 */
const RENDER_HOST = "https://flopram.onrender.com";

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
  if (url.startsWith("/")) return `${RENDER_HOST}${url}`;
  return `${RENDER_HOST}/${url}`;
}
