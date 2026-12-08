import { Router, Response } from "express";
import dns from "dns";
import net from "net";
import { authenticate, AuthRequest } from "../middleware/auth";

const router = Router();

// 4.4.6 — GET /api/link-preview?url= (new; audit §1.1/§6). The
// Message.linkPreview column existed but nothing server-side ever wrote
// it, and there was no preview service at all. This route fetches the
// page and returns { url, title, description, image } for chat link
// cards. It returns the preview JSON only — it does not write
// Message.linkPreview (clients may store the JSON they receive);
// in-memory caching by URL (1h TTL) keeps repeated pastes cheap.
//
// SSRF guard: only http/https, no embedded credentials, the hostname is
// resolved and EVERY resolved address is checked against private /
// loopback / link-local / reserved ranges before connecting, redirects
// are followed manually (max 3) with each hop re-validated, 5s timeout,
// 1 MB body cap, HTML only. No internal resource is ever exposed.

const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 5000;
const MAX_BODY_BYTES = 1024 * 1024;
const CACHE_TTL_MS = 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 500;

type Preview = { url: string; title: string | null; description: string | null; image: string | null };
const cache = new Map<string, { preview: Preview; expiresAt: number }>();

function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIP(ip) === 0) return true;
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 10) return true; // 10/8
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16/12
    if (a === 192 && b === 168) return true; // 192.168/16
    if (a === 127) return true; // 127/8 loopback
    if (a === 169 && b === 254) return true; // 169.254/16 link-local
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64/10 CGNAT
    if (a === 192 && b === 0 && ip.startsWith("192.0.0.")) return true; // 192.0.0/24
    if (a === 192 && b === 0 && ip.startsWith("192.0.2.")) return true; // 192.0.2/24 TEST-NET-1
    if (a === 198 && b === 51) return true; // 198.51.100/24 TEST-NET-2
    if (a === 203 && b === 0 && ip.startsWith("203.0.113.")) return true; // 203.0.113/24 TEST-NET-3
    if (a >= 224) return true; // 224/4 multicast + 240/4 reserved
    return false;
  }
  // IPv6
  const lower = ip.toLowerCase();
  if (lower === "::1" || lower === "::") return true;
  if (lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) return true; // fe80::/10 link-local
  if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // fc00::/7 unique-local
  if (lower.startsWith("ff")) return true; // ff00::/8 multicast
  if (lower.startsWith("::ffff:")) return isPrivateOrReservedIp(lower.slice("::ffff:".length)); // IPv4-mapped
  return false;
}

async function assertPublicUrl(url: URL): Promise<void> {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("only http and https URLs are allowed");
  }
  if (url.username || url.password) throw new Error("URLs with credentials are not allowed");
  const hostname = url.hostname;
  if (!hostname) throw new Error("URL must have a hostname");
  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) throw new Error("URL resolves to a private or reserved address");
    return;
  }
  // Resolve ALL addresses (v4+v6) and reject if ANY is private — a
  // hostname with one public and one private answer must not be fetched.
  let addresses: dns.LookupAddress[];
  try {
    addresses = await dns.promises.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new Error("could not resolve hostname");
  }
  if (addresses.length === 0) throw new Error("could not resolve hostname");
  for (const addr of addresses) {
    if (isPrivateOrReservedIp(addr.address)) {
      throw new Error("URL resolves to a private or reserved address");
    }
  }
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => {
      try { return String.fromCodePoint(parseInt(h, 16)); } catch { return ""; }
    })
    .replace(/&#(\d+);/g, (_m, d) => {
      try { return String.fromCodePoint(parseInt(d, 10)); } catch { return ""; }
    })
    .replace(/&nbsp;/gi, " ");
}

function metaContent(html: string, attr: string, value: string): string | null {
  const re = new RegExp(
    `<meta[^>]*${attr}\\s*=\\s*["']${value}["'][^>]*content\\s*=\\s*["']([^"']*)["']`,
    "i"
  );
  const m = html.match(re);
  if (m) return m[1];
  const re2 = new RegExp(
    `<meta[^>]*content\\s*=\\s*["']([^"']*)["'][^>]*${attr}\\s*=\\s*["']${value}["']`,
    "i"
  );
  const m2 = html.match(re2);
  return m2 ? m2[1] : null;
}

function parsePreview(html: string, finalUrl: string): Preview {
  const titleMatch = html.match(/<title[^>]*>([\s\S]{0,500}?)<\/title>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1].replace(/<[^>]+/g, "").trim()).slice(0, 200) || null : null;
  const descriptionRaw =
    metaContent(html, "property", "og:description") ||
    metaContent(html, "name", "description") ||
    metaContent(html, "name", "twitter:description");
  const description = descriptionRaw ? decodeEntities(descriptionRaw.trim()).slice(0, 500) : null;
  const imageRaw =
    metaContent(html, "property", "og:image") ||
    metaContent(html, "name", "twitter:image");
  let image: string | null = null;
  if (imageRaw) {
    try {
      const resolved = new URL(imageRaw.trim(), finalUrl);
      if (resolved.protocol === "http:" || resolved.protocol === "https:") {
        image = resolved.toString();
      }
    } catch {}
  }
  return { url: finalUrl, title, description, image };
}

async function fetchPreview(startUrl: string): Promise<Preview> {
  let current = new URL(startUrl);
  let response: globalThis.Response | null = null;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicUrl(current);
    response = await fetch(current.toString(), {
      redirect: "manual",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        "User-Agent": "FlopramLinkPreview/1.0 (+https://flopram.vercel.app)",
        Accept: "text/html,application/xhtml+xml",
      },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location || hop === MAX_REDIRECTS) {
        throw new Error("too many redirects");
      }
      current = new URL(location, current);
      continue;
    }
    break;
  }
  if (!response || !response.ok) {
    throw new Error(`fetch failed with status ${response?.status ?? "unknown"}`);
  }
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/html") && !contentType.includes("application/xhtml+xml")) {
    return { url: current.toString(), title: null, description: null, image: null };
  }
  // Stream with a hard 1 MB cap instead of trusting Content-Length.
  const reader = response.body?.getReader();
  if (!reader) throw new Error("empty response");
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      try { await reader.cancel(); } catch {}
      throw new Error("page too large");
    }
    chunks.push(value);
    // Title/meta live in <head>; stop early once we have </head> to avoid
    // downloading a huge body for a preview.
    const soFar = Buffer.concat(chunks).toString("utf-8");
    if (soFar.toLowerCase().includes("</head>")) break;
  }
  const html = Buffer.concat(chunks).toString("utf-8");
  return parsePreview(html, current.toString());
}

router.get("/", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const raw = req.query.url as string | undefined;
    if (!raw) return res.status(400).json({ error: "url query parameter required" });
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      return res.status(400).json({ error: "invalid url" });
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return res.status(400).json({ error: "only http and https URLs are allowed" });
    }
    const cacheKey = parsed.toString();
    const hit = cache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) return res.json(hit.preview);
    if (hit) cache.delete(cacheKey);
    const preview = await fetchPreview(cacheKey);
    if (cache.size >= CACHE_MAX_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
    cache.set(cacheKey, { preview, expiresAt: Date.now() + CACHE_TTL_MS });
    return res.json(preview);
  } catch (err: any) {
    const msg = String(err?.message || "preview failed");
    if (
      msg.includes("private or reserved") ||
      msg.includes("only http") ||
      msg.includes("credentials") ||
      msg.includes("resolve")
    ) {
      return res.status(400).json({ error: msg });
    }
    if (msg.includes("too many redirects") || msg.includes("page too large")) {
      return res.status(400).json({ error: msg });
    }
    if (msg.includes("timed out") || msg.includes("TimeoutError") || msg.includes("aborted")) {
      return res.status(504).json({ error: "preview fetch timed out" });
    }
    return res.status(502).json({ error: "could not fetch link preview" });
  }
});

export default router;
