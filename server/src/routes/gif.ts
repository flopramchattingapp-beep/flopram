import { Router, Response } from "express";
import { authenticate, AuthRequest } from "../middleware/auth";

// 4.4.6 — GET /api/gif/search?q= (new; Phase 3). There was no GIF source
// anywhere in the app: no route, no model, no key. This route proxies
// Giphy search so the native GIF picker has a real backend to call.
// It needs GIPHY_API_KEY in the server env (Render dashboard; declare it
// in render.yaml when the key exists). Without the key it answers
// 503 { configured: false, error } — the picker shows an honest
// "GIFs need a provider key" empty state instead of a dead button.
// Giphy is the only provider wired; Tenor would be the same shape with a
// different response parse if the user prefers it later.

const router = Router();

const GIPHY_SEARCH_URL = "https://api.giphy.com/v1/gifs/search";

type GifResult = {
  id: string;
  title: string | null;
  url: string;
  previewUrl: string | null;
  width: number | null;
  height: number | null;
};

router.get("/search", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const apiKey = process.env.GIPHY_API_KEY?.trim();
    if (!apiKey) {
      return res.status(503).json({
        configured: false,
        error: "GIF search needs a Giphy API key (GIPHY_API_KEY) on the server.",
      });
    }
    const q = String(req.query.q ?? "").trim();
    if (q.length < 1 || q.length > 200) {
      return res.status(400).json({ error: "q (1-200 characters) is required" });
    }
    const limitRaw = Number(req.query.limit ?? 24);
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 1), 50) : 24;
    const url = new URL(GIPHY_SEARCH_URL);
    url.searchParams.set("api_key", apiKey);
    url.searchParams.set("q", q);
    url.searchParams.set("limit", String(limit));
    url.searchParams.set("rating", "pg-13");
    url.searchParams.set("lang", "en");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    let upstream: globalThis.Response;
    try {
      upstream = await fetch(url.toString(), { signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
    if (!upstream.ok) {
      return res.status(502).json({ error: "GIF provider is unavailable right now." });
    }
    const body: any = await upstream.json();
    const results: GifResult[] = Array.isArray(body?.data)
      ? body.data
          .map((item: any) => {
            const original = item?.images?.original ?? {};
            const fixed = item?.images?.fixed_width ?? {};
            return {
              id: String(item?.id ?? ""),
              title: typeof item?.title === "string" && item.title.trim() ? item.title.trim() : null,
              url: typeof original.url === "string" ? original.url : "",
              previewUrl:
                typeof fixed.url === "string"
                  ? fixed.url
                  : typeof item?.images?.preview_gif?.url === "string"
                    ? item.images.preview_gif.url
                    : null,
              width: Number.isFinite(Number(original.width)) ? Number(original.width) : null,
              height: Number.isFinite(Number(original.height)) ? Number(original.height) : null,
            } as GifResult;
          })
          .filter((g: GifResult) => g.id && g.url)
      : [];
    return res.json({ configured: true, results });
  } catch {
    return res.status(500).json({ error: "Server error" });
  }
});

export default router;
