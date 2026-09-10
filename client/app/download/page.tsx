"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Smartphone, AppWindow, Laptop, Terminal, Globe, QrCode, ChevronDown, ArrowRight, BadgeCheck } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import Logo from "@/components/Logo";
import { Skeleton } from "@/components/ui/Skeleton";
import { useDeviceContext } from "@/context/DeviceContext";

type ReleaseAsset = { name: string; browser_download_url: string; size: number };
type Release = { tag_name: string; assets: ReleaseAsset[]; html_url: string; published_at: string; draft?: boolean };

const VERSION = "v3.4.14";
const RELEASE_DATE = "Sep 10, 2026";


const PLATFORMS = [
  { id: "ios", label: "iOS", Icon: Smartphone, file: "ipa", sub: "iPhone • iPad • 14+", color: "from-zinc-700 to-zinc-800", req: "iOS 14+ • 45 MB", cta: "Download for iOS" },
  { id: "android", label: "Android", Icon: Smartphone, file: ".apk", sub: "Phone • Tablet", color: "from-emerald-600 to-teal-600", req: "Android 8+ • 38 MB", cta: "Download for Android" },
  { id: "windows", label: "Windows", Icon: AppWindow, file: "msi", sub: "10 / 11 • x64", color: "from-blue-600 to-cyan-600", req: "Windows 10+ • 52 MB", cta: "Download for Windows" },
  { id: "macos", label: "macOS", Icon: Laptop, file: "dmg", sub: "Intel & Silicon", color: "from-zinc-600 to-zinc-800", req: "macOS 12+ • 58 MB", cta: "Download for macOS" },
  { id: "linux", label: "Linux", Icon: Terminal, file: "appimage", sub: "AppImage • deb", color: "from-amber-600 to-orange-600", req: "Ubuntu 20+ • 55 MB", cta: "Download for Linux" },
  { id: "web", label: "Web", Icon: Globe, file: "", sub: "No install", color: "from-violet-600 to-indigo-600", req: "Any browser • 0 MB", cta: "Open Web App", href: "/chat" },
];

const SYS_REQS: Record<string, { os: string; ram: string; disk: string; extra: string }> = {
  ios: { os: "iOS 14+ / iPadOS 14+", ram: "2 GB", disk: "45 MB", extra: "Safari Add to Home Screen for PWA" },
  android: { os: "Android 8.0+ (Oreo)", ram: "2 GB", disk: "38 MB", extra: "Allow Install unknown apps for APK sideload" },
  windows: { os: "Windows 10 / 11 (x64)", ram: "4 GB", disk: "52 MB", extra: "SmartScreen → More info → Run anyway (unsigned)" },
  macos: { os: "macOS 12 Monterey+", ram: "4 GB", disk: "58 MB", extra: "Unsigned: xattr -cr /Applications/Flopram.app" },
  linux: { os: "Ubuntu 20.04+ / Fedora 36+", ram: "4 GB", disk: "55 MB", extra: "chmod +x AppImage or apt install .deb" },
  web: { os: "Chrome 90+, Safari 14+, Firefox 90+", ram: "—", disk: "0 MB", extra: "PWA ready, no install" },
};

export default function DownloadPage() {
  const [desktopRelease, setDesktopRelease] = useState<Release | null>(null);
  const [mobileRelease, setMobileRelease] = useState<Release | null>(null);
  const [legacyRelease, setLegacyRelease] = useState<Release | null>(null);
  const [loading, setLoading] = useState(true);
  const [openReq, setOpenReq] = useState<string | null>(null);

  // Separate release trains: desktop-v* (MSI/DMG/AppImage) and mobile-v* (APK/IPA).
  // Repo is private, so unauthenticated GitHub API 404s in the browser. Use
  // hardcoded known releases with direct download URLs; still try live fetch
  // for future releases (silently falls back to hardcoded on 404/rate-limit).
  const HARDCODED: Release[] = [
    {
      tag_name: "mobile-v3.4.14",
      html_url: "https://github.com/mark-erick/flopram/releases/tag/mobile-v3.4.14",
      published_at: "2026-09-10T12:00:00Z",
      assets: [
        { name: "Flopram-3.4.14-android.apk", browser_download_url: "https://flopram.vercel.app/downloads/Flopram-3.4.14-android.apk", size: 0 },
      ],
    },
    {
      tag_name: "desktop-v3.4.14",
      html_url: "https://github.com/mark-erick/flopram/releases/tag/desktop-v3.4.14",
      published_at: "2026-09-10T12:00:00Z",
      assets: [
        { name: "Flopram_3.4.14_x64_en-US.msi", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.14_x64_en-US.msi", size: 0 },
        { name: "Flopram_3.4.14_x64-setup.exe", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.14_x64-setup.exe", size: 0 },
        { name: "Flopram_3.4.14_aarch64.dmg", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.14_aarch64.dmg", size: 0 },
      ],
    },
    {
      tag_name: "mobile-v3.4.13",
      html_url: "https://github.com/mark-erick/flopram/releases/tag/mobile-v3.4.13",
      published_at: "2026-09-10T12:00:00Z",
      assets: [
        { name: "Flopram-3.4.13-android.apk", browser_download_url: "https://flopram.vercel.app/downloads/Flopram-3.4.13-android.apk", size: 0 },
      ],
    },
    {
      tag_name: "mobile-v3.4.12",
      html_url: "https://github.com/mark-erick/flopram/releases/tag/mobile-v3.4.12",
      published_at: "2026-09-09T12:00:00Z",
      assets: [
        { name: "Flopram-3.4.12-android.apk", browser_download_url: "https://flopram.vercel.app/downloads/Flopram-3.4.12-android.apk", size: 0 },
      ],
    },
    {
      tag_name: "mobile-v3.4.11",
      html_url: "https://github.com/mark-erick/flopram/releases/tag/mobile-v3.4.11",
      published_at: "2026-09-09T12:00:00Z",
      assets: [
        { name: "Flopram-3.4.11-android.apk", browser_download_url: "https://flopram.vercel.app/downloads/Flopram-3.4.11-android.apk", size: 0 },
      ],
    },
    {
      tag_name: "mobile-v3.4.10",
      html_url: "https://github.com/mark-erick/flopram/releases/tag/mobile-v3.4.10",
      published_at: "2026-09-09T12:00:00Z",
      assets: [
        { name: "Flopram-3.4.10-android.apk", browser_download_url: "https://flopram.vercel.app/downloads/Flopram-3.4.10-android.apk", size: 0 },
      ],
    },
    {
      tag_name: "mobile-v3.4.9",
      html_url: "https://github.com/mark-erick/flopram/releases/tag/mobile-v3.4.9",
      published_at: "2026-09-09T12:00:00Z",
      assets: [
        { name: "Flopram-3.4.9-android.apk", browser_download_url: "https://flopram.vercel.app/downloads/Flopram-3.4.9-android.apk", size: 0 },
      ],
    },
    {
      tag_name: "mobile-v3.4.8",
      html_url: "https://github.com/mark-erick/flopram/releases/tag/mobile-v3.4.8",
      published_at: "2026-09-09T12:00:00Z",
      assets: [
        { name: "Flopram-3.4.8-android.apk", browser_download_url: "https://flopram.vercel.app/downloads/Flopram-3.4.8-android.apk", size: 0 },
      ],
    },
    {
      tag_name: "mobile-v3.4.7",
      html_url: "https://github.com/mark-erick/flopram/releases/tag/mobile-v3.4.7",
      published_at: "2026-09-09T12:00:00Z",
      assets: [
        { name: "Flopram-3.4.7-android.apk", browser_download_url: "https://flopram.vercel.app/downloads/Flopram-3.4.7-android.apk", size: 0 },
      ],
    },
    {
      tag_name: "desktop-v3.4.9",
      html_url: "https://github.com/mark-erick/flopram/releases/tag/desktop-v3.4.9",
      published_at: "2026-09-09T12:00:00Z",
      assets: [
        { name: "Flopram_3.4.9_x64_en-US.msi", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.9_x64_en-US.msi", size: 0 },
        { name: "Flopram_3.4.9_x64-setup.exe", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.9_x64-setup.exe", size: 0 },
        { name: "Flopram_3.4.9_aarch64.dmg", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.9_aarch64.dmg", size: 0 },
      ],
    },
    {
      tag_name: "desktop-v3.4.8",
      html_url: "https://github.com/mark-erick/flopram/releases/tag/desktop-v3.4.8",
      published_at: "2026-09-09T12:00:00Z",
      assets: [
        { name: "Flopram_3.4.8_x64_en-US.msi", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.8_x64_en-US.msi", size: 0 },
        { name: "Flopram_3.4.8_x64-setup.exe", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.8_x64-setup.exe", size: 0 },
        { name: "Flopram_3.4.8_aarch64.dmg", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.8_aarch64.dmg", size: 0 },
      ],
    },
    {
      tag_name: "desktop-v3.4.6",
      html_url: "https://github.com/mark-erick/flopram/releases/tag/desktop-v3.4.6",
      published_at: "2026-09-09T00:00:00Z",
      assets: [
        { name: "Flopram_3.4.6_x64_en-US.msi", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.6_x64_en-US.msi", size: 0 },
        { name: "Flopram_3.4.6_x64-setup.exe", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.6_x64-setup.exe", size: 0 },
        { name: "Flopram_3.4.6_aarch64.dmg", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.6_aarch64.dmg", size: 0 },
      ],
    },
    {
      tag_name: "desktop-v3.4.5",
      html_url: "https://github.com/mark-erick/flopram/releases/tag/desktop-v3.4.5",
      published_at: "2026-09-08T22:00:00Z",
      assets: [
        { name: "Flopram_3.4.5_x64_en-US.msi", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.5_x64_en-US.msi", size: 0 },
        { name: "Flopram_3.4.5_x64-setup.exe", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.5_x64-setup.exe", size: 0 },
        { name: "Flopram_3.4.5_aarch64.dmg", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.5_aarch64.dmg", size: 0 },
      ],
    },
    {
      tag_name: "mobile-v3.4.5",
      html_url: "https://github.com/mark-erick/flopram/releases/tag/mobile-v3.4.5",
      published_at: "2026-09-08T22:00:00Z",
      assets: [
        { name: "Flopram-android-debug.apk", browser_download_url: "https://flopram.vercel.app/downloads/Flopram-android-debug.apk", size: 0 },
      ],
    },
    {
      tag_name: "desktop-v3.4.4",
      html_url: "https://github.com/mark-erick/flopram/releases/tag/desktop-v3.4.4",
      published_at: "2026-09-08T21:00:00Z",
      assets: [
        { name: "Flopram_3.4.4_x64_en-US.msi", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.4_x64_en-US.msi", size: 0 },
        { name: "Flopram_3.4.4_x64-setup.exe", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.4_x64-setup.exe", size: 0 },
        { name: "Flopram_3.4.4_aarch64.dmg", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.4_aarch64.dmg", size: 0 },
      ],
    },
    {
      tag_name: "mobile-v3.4.4",
      html_url: "https://github.com/mark-erick/flopram/releases/tag/mobile-v3.4.4",
      published_at: "2026-09-08T21:00:00Z",
      assets: [
        { name: "Flopram-android-debug.apk", browser_download_url: "https://flopram.vercel.app/downloads/Flopram-android-debug.apk", size: 0 },
      ],
    },
    {
      tag_name: "desktop-v3.4.2",
      html_url: "https://github.com/mark-erick/flopram/releases/tag/desktop-v3.4.2",
      published_at: "2026-09-08T04:00:00Z",
      assets: [
        { name: "Flopram_3.4.2_x64_en-US.msi", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.2_x64_en-US.msi", size: 0 },
        { name: "Flopram_3.4.2_x64-setup.exe", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.2_x64-setup.exe", size: 0 },
        { name: "Flopram_3.4.2_aarch64.dmg", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.2_aarch64.dmg", size: 0 },
      ],
    },
    {
      tag_name: "mobile-v3.4.2",
      html_url: "https://github.com/mark-erick/flopram/releases/tag/mobile-v3.4.2",
      published_at: "2026-09-08T04:00:00Z",
      assets: [
        { name: "Flopram-android-debug.apk", browser_download_url: "https://flopram.vercel.app/downloads/Flopram-android-debug.apk", size: 0 },
      ],
    },
    {
      tag_name: "desktop-v3.4.1",
      html_url: "https://github.com/mark-erick/flopram/releases/tag/desktop-v3.4.1",
      published_at: "2026-09-07T03:00:00Z",
      assets: [
        { name: "Flopram_3.4.1_x64_en-US.msi", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.1_x64_en-US.msi", size: 0 },
        { name: "Flopram_3.4.1_x64-setup.exe", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.1_x64-setup.exe", size: 0 },
        { name: "Flopram_3.4.1_aarch64.dmg", browser_download_url: "https://flopram.vercel.app/downloads/Flopram_3.4.1_aarch64.dmg", size: 0 },
      ],
    },
    {
      tag_name: "mobile-v3.4.1",
      html_url: "https://github.com/mark-erick/flopram/releases/tag/mobile-v3.4.1",
      published_at: "2026-09-07T03:00:00Z",
      assets: [
        { name: "Flopram-android-debug.apk", browser_download_url: "https://flopram.vercel.app/downloads/Flopram-android-debug.apk", size: 0 },
      ],
    },

  ];

  useEffect(() => {
    let cancelled = false;
    const probe = async (candidates: Release[]) => {
      for (const cand of candidates) {
        const url = cand.assets[0]?.browser_download_url;
        if (!url) continue;
        try {
          const r = await fetch(url, { method: "HEAD", cache: "no-store" });
          if (r.ok) return cand;
        } catch {}
        // offline or CORS — treat as ok to avoid blocking downloads
        // but for Vercel public files HEAD should succeed; on error try next
      }
      return candidates[0] || null;
    };
    (async () => {
      const desktopCands = HARDCODED.filter((x) => x.tag_name.startsWith("desktop-v"));
      const mobileCands = HARDCODED.filter((x) => x.tag_name.startsWith("mobile-v"));
      const [desktop, mobile] = await Promise.all([probe(desktopCands), probe(mobileCands)]);
      if (cancelled) return;
      // If probe picked a future release whose binaries 404, it falls back to the newest live one
      setDesktopRelease(desktop);
      setMobileRelease(mobile);
      setLegacyRelease(HARDCODED.find((x) => /^v\d/.test(x.tag_name)) || null);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, []);

  const MOBILE_IDS = ["ios", "android"];
  const relFor = (id: string) =>
    MOBILE_IDS.includes(id) ? mobileRelease || legacyRelease : desktopRelease || legacyRelease;
  const findAsset = (patterns: string[], rel: Release | null) => {
    if (!rel) return null;
    const lower = patterns.map((p) => p.toLowerCase());
    return rel.assets.find((a) => lower.some((p) => a.name.toLowerCase().includes(p))) || null;
  };
  const anyRelease = desktopRelease || mobileRelease || legacyRelease;

  // Detect the visitor's OS to recommend + surface their build first.
  const { os } = useDeviceContext();
  const OS_TO_PLATFORM: Record<string, string> = {
    ios: "ios",
    android: "android",
    windows: "windows",
    macos: "macos",
    linux: "linux",
  };
  const recommendedId = OS_TO_PLATFORM[os] || null;
  const orderedPlatforms = [...PLATFORMS].sort(
    (a, b) => (b.id === recommendedId ? 1 : 0) - (a.id === recommendedId ? 1 : 0)
  );

  // Real QR: deep-link straight to the APK when published, else this page.
  const apkAsset = findAsset([".apk"], mobileRelease || legacyRelease);
  const qrValue =
    apkAsset?.browser_download_url ||
    (typeof window !== "undefined" ? `${window.location.origin}/download` : "https://flopram.vercel.app/download");

  return (
    <div className="h-full overflow-hidden bg-[#050508] text-white flex flex-col">
      <main className="flex-1 overflow-y-auto overscroll-contain pb-20">
      <div className="sticky top-0 z-20 bg-[#050508]/70 backdrop-blur-xl border-b border-white/[0.06]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <Logo variant="icon" size="sm" />
            <span className="font-semibold tracking-tight">Flopram</span>
            <span className="hidden sm:inline text-white/30 text-xs ml-1">Download • {VERSION}</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link href="/features" className="hidden sm:inline text-white/60 hover:text-white text-xs px-3 py-1.5">
              Features
            </Link>
            <Link href="/chat" className="px-4 py-1.5 rounded-full bg-white text-black text-xs font-medium hover:bg-white/90">
              Open Web App
            </Link>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 w-full">
        <div className="text-center max-w-2xl mx-auto">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.06] border border-white/10 text-xs">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" /> {VERSION} • {RELEASE_DATE} • Stable
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight mt-3">Download Flopram</h1>
          <p className="text-white/50 text-sm mt-2">Every platform, one version. Direct downloads, no store needed. Web is instant.</p>
          {loading ? (
            <div className="mt-3 flex justify-center">
              <Skeleton className="h-3 w-40 rounded-full" />
            </div>
          ) : anyRelease ? (
            <div className="text-white/40 text-xs mt-2 font-mono space-y-0.5">
              {desktopRelease && (
                <p>
                  Desktop: {desktopRelease.tag_name} • {new Date(desktopRelease.published_at).toLocaleDateString()} •{" "}
                  <a href={desktopRelease.html_url} target="_blank" rel="noreferrer" className="underline hover:text-white">
                    Release notes
                  </a>
                </p>
              )}
              {mobileRelease && (
                <p>
                  Mobile: {mobileRelease.tag_name} • {new Date(mobileRelease.published_at).toLocaleDateString()} •{" "}
                  <a href={mobileRelease.html_url} target="_blank" rel="noreferrer" className="underline hover:text-white">
                    Release notes
                  </a>
                </p>
              )}
              {!desktopRelease && !mobileRelease && legacyRelease && (
                <p>
                  Latest: {legacyRelease.tag_name} • {new Date(legacyRelease.published_at).toLocaleDateString()} •{" "}
                  <a href={legacyRelease.html_url} target="_blank" rel="noreferrer" className="underline hover:text-white">
                    Release notes
                  </a>
                </p>
              )}
            </div>
          ) : (
            <p className="text-white/30 text-xs mt-2">No published builds yet — tag <code className="bg-white/10 px-1 py-0.5 rounded">desktop-v3.3.0</code> or <code className="bg-white/10 px-1 py-0.5 rounded">mobile-v3.3.0</code> to publish.</p>
          )}
        </div>

        {/* Platform cards - 6 (your OS first) */}
        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {orderedPlatforms.map((p) => {
            const rel = relFor(p.id);
            const asset = p.file ? findAsset(p.id === "windows" ? ["msi", "exe"] : [p.file], rel) : null;
            const href = (p as any).href || asset?.browser_download_url || (rel ? rel.html_url : "#");
            const isWeb = p.id === "web";
            const isIOS = p.id === "ios";

            return (
              <div key={p.id} className="group relative rounded-2xl bg-white/[0.04] border border-white/[0.06] backdrop-blur-xl p-5 hover:bg-white/[0.06] hover:border-white/10 transition-all hover:scale-[1.01] flex flex-col overflow-hidden">
                <div className={`absolute inset-0 bg-gradient-to-br ${p.color} opacity-0 group-hover:opacity-10 transition-opacity pointer-events-none`} />
                <div className="relative">
                  <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${p.color} flex items-center justify-center shadow-sm`}><p.Icon className="w-5 h-5 text-white" /></div>
                  <div className="flex items-baseline justify-between mt-3">
                    <h3 className="font-semibold text-sm">{p.label}</h3>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-white/60 font-mono">{rel ? rel.tag_name : VERSION}</span>
                  </div>
                  {p.id === recommendedId && (
                    <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
                      <BadgeCheck className="w-3.5 h-3.5" /> Recommended for this device
                    </p>
                  )}
                  <p className="text-white/40 text-xs mt-0.5">{p.sub}</p>
                  <p className="text-white/30 text-[11px] mt-1">{p.req}</p>

                  <div className="mt-3">
                    {loading ? (
                      <Skeleton className="h-3 w-24 rounded-full" />
                    ) : asset ? (
                      <p className="text-emerald-400 text-xs font-mono truncate">
                        {asset.name}{asset.size ? ` • ${(asset.size / 1024 / 1024).toFixed(1)} MB` : ""}
                      </p>
                    ) : isWeb ? (
                      <p className="text-white/30 text-xs">Instant • PWA ready</p>
                    ) : rel ? (
                      <p className="text-white/30 text-xs">No asset in {rel.tag_name}</p>
                    ) : (
                      <p className="text-white/20 text-xs">Build on tag push</p>
                    )}
                  </div>

                  <div className="mt-4">
                    {isWeb ? (
                      <Link href="/chat" className="block w-full py-2.5 rounded-xl bg-white text-black text-sm font-medium text-center hover:bg-white/90 transition-colors">
                        {p.cta}
                      </Link>
                    ) : isIOS && !asset ? (
                      <button
                        onClick={() => alert("iOS PWA:\n1) Open flopram.com in Safari\n2) Share → Add to Home Screen\n3) Open from home screen")}
                        className="w-full py-2.5 rounded-xl bg-white text-black text-sm font-medium hover:bg-white/90 transition-colors"
                      >
                        {p.cta}
                      </button>
                    ) : asset ? (
                      <a href={href} className="block w-full py-2.5 rounded-xl bg-white text-black text-sm font-medium text-center hover:bg-white/90 transition-colors">
                        {p.cta}
                      </a>
                    ) : (
                      <button disabled className="w-full py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-white/20 text-sm cursor-not-allowed">
                        Coming soon
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Mobile QR Section */}
        <div className="mt-10 rounded-2xl bg-white/[0.04] border border-white/[0.06] backdrop-blur-xl p-6 grid sm:grid-cols-3 gap-6 items-center">
          <div className="sm:col-span-2">
              <h3 className="font-semibold flex items-center gap-2">
                <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-600 to-indigo-600 flex items-center justify-center"><QrCode className="w-4 h-4 text-white" /></span> Quick phone install
              </h3>
            <p className="text-white/40 text-xs mt-1">Scan to download or open web app instantly. Works for iOS PWA and Android APK.</p>
            <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-xl bg-white/[0.04] border border-white/[0.06] p-3 text-center">
                <div className="text-white font-medium">iOS</div>
                <div className="text-white/40 text-[11px] mt-0.5">Safari → Share → Add to Home Screen</div>
              </div>
              <div className="rounded-xl bg-white/[0.04] border border-white/[0.06] p-3 text-center">
                <div className="text-white font-medium">Android</div>
                <div className="text-white/40 text-[11px] mt-0.5">Scan → Download .apk → Allow unknown</div>
              </div>
              <div className="rounded-xl bg-white/[0.04] border border-white/[0.06] p-3 text-center">
                <div className="text-white font-medium">Web</div>
                <div className="text-white/40 text-[11px] mt-0.5">Scan → Open flopram.com/chat</div>
              </div>
            </div>
          </div>
          <div className="flex flex-col items-center gap-3">
            <div className="rounded-xl bg-white p-2.5 flex flex-col items-center gap-1.5">
              <QRCodeSVG value={qrValue} size={132} level="M" />
              <span className="text-[8px] font-mono text-black/60">{apkAsset ? "Scan to download APK" : "flopram.com/download"}</span>
            </div>
            <p className="text-white/30 text-[11px] font-mono">Scan with camera</p>
            <div className="flex gap-2">
              <a href="/chat" className="px-3 py-1.5 rounded-full bg-white text-black text-xs font-medium">Open Web</a>
              <button onClick={() => navigator.clipboard?.writeText(window.location.origin + "/download")} className="px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/10 text-white/60 text-xs">Copy link</button>
            </div>
          </div>
        </div>

        {/* System Requirements Accordion */}
        <div className="mt-8">
          <h3 className="font-semibold">System Requirements</h3>
          <p className="text-white/40 text-xs mt-1">Optimized for modern devices. Dark mode base, runs everywhere.</p>
          <div className="mt-4 grid gap-2">
            {PLATFORMS.map((p) => {
              const req = SYS_REQS[p.id as keyof typeof SYS_REQS];
              const isOpen = openReq === p.id;
              return (
                <div key={p.id} className="rounded-2xl bg-white/[0.03] border border-white/[0.06] backdrop-blur-xl overflow-hidden">
                  <button onClick={() => setOpenReq(isOpen ? null : p.id)} className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-white/[0.03] transition-colors">
                    <div className="flex items-center gap-3">
                      <span className="w-8 h-8 rounded-lg bg-white/[0.06] border border-white/10 flex items-center justify-center"><p.Icon className="w-4 h-4 text-white/70" /></span>
                      <div>
                        <div className="text-sm font-medium">{p.label} • {req.os}</div>
                        <div className="text-white/40 text-xs">{p.sub}</div>
                      </div>
                    </div>
                    <span className={`w-7 h-7 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-white/40 transition-transform ${isOpen ? "rotate-180" : ""}`}><ChevronDown className="w-4 h-4" /></span>
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-4 pt-0 grid sm:grid-cols-3 gap-3 text-xs">
                      <div className="rounded-xl bg-white/[0.04] border border-white/[0.06] p-3">
                        <div className="text-white/40">OS</div>
                        <div className="text-white mt-0.5">{req.os}</div>
                      </div>
                      <div className="rounded-xl bg-white/[0.04] border border-white/[0.06] p-3">
                        <div className="text-white/40">Memory / Disk</div>
                        <div className="text-white mt-0.5">
                          {req.ram} • {req.disk}
                        </div>
                      </div>
                      <div className="rounded-xl bg-white/[0.04] border border-white/[0.06] p-3">
                        <div className="text-white/40">Notes</div>
                        <div className="text-white/70 mt-0.5">{req.extra}</div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
          <Link href="/chat" className="px-6 py-2.5 rounded-full bg-white text-black text-sm font-medium text-center hover:bg-white/90 inline-flex items-center gap-1.5">Continue to Web App <ArrowRight className="w-4 h-4" /></Link>
          <Link href="/features" className="px-6 py-2.5 rounded-full bg-white/[0.06] border border-white/10 text-white/70 text-sm text-center hover:text-white hover:bg-white/10">Explore Features</Link>
        </div>
      </div>
    </main>
    </div>
  );
}
