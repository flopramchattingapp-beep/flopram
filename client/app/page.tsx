"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Logo from "@/components/Logo";
import FlopMascot from "@/components/landing/FlopMascot";
import FlopBook from "@/components/landing/FlopBook";
import FeatureShowcase from "@/components/landing/FeatureShowcase";
import LandingReveal from "@/components/landing/LandingReveal";
import { useDeviceContext } from "@/context/DeviceContext";
import {
  Apple,
  ArrowRight,
  Globe,
  Laptop,
  Menu,
  MessageCircle,
  Monitor,
  Sparkles,
  Smartphone,
  Terminal,
  UsersRound,
  X,
} from "lucide-react";

const VERSION = "v4.4.6";

const PLATFORMS = [
  { id: "android", label: "Android", sub: "Phone & tablet", icon: Smartphone },
  { id: "windows", label: "Windows", sub: "10 / 11", icon: Monitor },
  { id: "ios", label: "iOS", sub: "Installable PWA", icon: Apple },
  { id: "macos", label: "macOS", sub: "Intel & Silicon", icon: Laptop },
  { id: "linux", label: "Linux", sub: "AppImage · deb", icon: Terminal },
  { id: "web", label: "Web", sub: "No install", icon: Globe },
];

const STATS = [
  { value: "6", label: "Ways to connect — web, phone & desktop" },
  { value: "0", label: "Phone numbers required" },
  { value: "24h", label: "Status & story expiry" },
  { value: "Free", label: "Core chat, no paywall" },
];

function Nav() {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  return (
    <header
      className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#05060a]/85 backdrop-blur-2xl"
      onKeyDown={(event) => {
        if (event.key === "Escape" && menuOpen) {
          setMenuOpen(false);
          menuButtonRef.current?.focus();
        }
      }}
    >
      <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <Logo variant="icon" size="sm" />
          <span className="font-semibold tracking-tight text-white">Flopram</span>
        </Link>

        <nav aria-label="Main navigation" className="hidden items-center gap-6 text-[13px] md:flex">
          <Link href="#explore" className="text-white/55 transition-colors hover:text-white">
            Explore
          </Link>
          <Link href="/features" className="text-white/55 transition-colors hover:text-white">
            Features
          </Link>
          <Link href="/about" className="text-white/55 transition-colors hover:text-white">About</Link>
          <Link href="/help" className="text-white/55 transition-colors hover:text-white">Help</Link>
          <Link href="/changelog" className="text-white/55 transition-colors hover:text-white">Updates</Link>
          <Link href="/download" className="text-white/55 transition-colors hover:text-white">
            Download
          </Link>
          <Link href="/login" className="text-white/55 transition-colors hover:text-white">
            Log in
          </Link>
          <Link
            href="/chat"
            className="group inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#07101b] transition-all hover:bg-cyan-100 hover:shadow-[0_0_26px_-10px_rgba(103,232,249,0.8)]"
          >
            Open web app
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </nav>

        <button
          ref={menuButtonRef}
          type="button"
          aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={menuOpen}
          aria-controls="mobile-navigation"
          onClick={() => setMenuOpen((open) => !open)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/80 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 md:hidden"
        >
          {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>
      <nav
        id="mobile-navigation"
        aria-label="Mobile navigation"
        hidden={!menuOpen}
        className="absolute inset-x-0 top-full border-b border-white/10 bg-[#070b14]/95 p-3 shadow-2xl backdrop-blur-2xl md:hidden"
      >
          <div className="mx-auto grid max-w-7xl gap-1">
            {[
              { href: "#explore", label: "Explore Flopram" },
              { href: "/features", label: "Features" },
              { href: "/download", label: "Download" },
              { href: "/about", label: "About" },
              { href: "/help", label: "Help centre" },
              { href: "/login", label: "Log in" },
              { href: "/chat", label: "Open web app" },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className="rounded-xl px-4 py-3 text-sm text-white/75 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
              >
                {item.label}
              </Link>
            ))}
          </div>
      </nav>
    </header>
  );
}

export default function Home() {
  const router = useRouter();
  const { isNative } = useDeviceContext();

  // Installed apps open the messaging shell directly after the first visit.
  useEffect(() => {
    if (!isNative) return;
    const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
    if (token) router.replace("/chat");
  }, [isNative, router]);

  if (isNative) {
    return (
      <div className="relative flex h-full flex-col overflow-y-auto bg-[#05060a] px-6 pb-10 pt-[max(2rem,env(safe-area-inset-top))] text-white">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(47,123,255,0.22),transparent_52%),radial-gradient(ellipse_at_100%_100%,rgba(34,211,238,0.1),transparent_45%)]" />
        <main className="relative mx-auto flex w-full max-w-md flex-1 flex-col justify-center">
          <div className="mb-10 flex flex-col items-center text-center">
            <div className="mb-6 rounded-[2rem] border border-white/10 bg-white/[0.06] p-4 shadow-[0_20px_70px_-24px_rgba(47,123,255,0.7)]">
              <Logo size="lg" />
            </div>
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-cyan-200/75">Welcome to</p>
            <h1 className="mt-2 text-4xl font-semibold tracking-tight">Flopram</h1>
            <p className="mt-3 max-w-xs text-sm leading-6 text-white/55">
              A calmer place for conversations, calls, and the moments you share.
            </p>
          </div>

          <div className="mb-8 grid grid-cols-3 gap-2 text-center text-[11px] text-white/60">
            {[
              { icon: MessageCircle, label: "Private chats" },
              { icon: UsersRound, label: "Your people" },
              { icon: Sparkles, label: "Made for mobile" },
            ].map(({ icon: Icon, label }) => (
              <div key={label} className="rounded-2xl border border-white/[0.08] bg-white/[0.035] px-2 py-4">
                <Icon className="mx-auto mb-2 h-5 w-5 text-cyan-200" aria-hidden="true" />
                {label}
              </div>
            ))}
          </div>

          {/* Web parity with the APK first-run: the same buddy welcome flow
              (Start → create account / sign in) instead of a bare form link. */}
          <Link
            href="/welcome"
            className="flex min-h-14 items-center justify-center rounded-full bg-gradient-to-r from-[#2f7bff] to-[#0ea5e9] px-6 text-sm font-semibold shadow-[0_14px_36px_-10px_rgba(47,123,255,0.65)] transition hover:brightness-110"
          >
            Get started
            <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            href="/login"
            className="mt-3 flex min-h-12 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-sm font-medium text-white/80 transition hover:bg-white/[0.08]"
          >
            I already have an account
          </Link>
          <p className="mt-6 text-center text-xs text-white/35">
            Start with the essentials. Camera, microphone, and location access are requested only when you use those features.
          </p>
        </main>
      </div>
    );
  }

  return (
    <div className="landing-page flex h-full flex-col overflow-hidden bg-transparent text-white">
      <Nav />

      <div className="landing-scroll flex-1 overflow-y-auto overscroll-contain">
        {/* ---------------------------------------------------------------- hero */}
        <section className="relative overflow-hidden">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_14%_8%,rgba(47,123,255,0.18),transparent_47%),radial-gradient(ellipse_at_86%_4%,rgba(34,211,238,0.1),transparent_42%),linear-gradient(180deg,rgba(7,11,22,0.72)_0%,rgba(5,6,10,0.58)_82%)]"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-[0.3] [background-image:radial-gradient(rgba(210,230,255,0.48)_0.7px,transparent_0.7px)] [background-size:34px_34px] [mask-image:radial-gradient(ellipse_at_54%_18%,black,transparent_72%)]"
          />
          <div aria-hidden className="pointer-events-none absolute -right-36 top-20 h-[36rem] w-[36rem] rounded-full border border-white/[0.035] sm:right-[-12rem]" />
          <div aria-hidden className="pointer-events-none absolute -right-20 top-36 h-[25rem] w-[25rem] rounded-full border border-cyan-100/[0.045] sm:right-[-5rem]" />

          <div className="relative mx-auto grid max-w-7xl items-center gap-8 px-4 py-12 sm:px-6 sm:py-16 lg:min-h-[650px] lg:grid-cols-[1.02fr_0.98fr] lg:gap-10 lg:py-20">
            <div className="landing-hero-intro relative z-10">
              <div className="inline-flex items-center gap-2.5 rounded-full border border-cyan-100/15 bg-cyan-100/[0.045] px-3.5 py-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-cyan-50/75">
                <span className="relative flex h-2 w-2">
                  <span className="landing-live-pulse absolute inline-flex h-full w-full rounded-full bg-cyan-300 opacity-35" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-cyan-300" />
                </span>
                Private by design · {VERSION}
              </div>

              <h1 className="mt-6 max-w-3xl text-[2.8rem] font-semibold leading-[0.96] tracking-[-0.055em] sm:text-6xl lg:text-[5rem]">
                Chat that
                <br />
                <span className="bg-gradient-to-r from-[#91baff] via-[#50a1ff] to-[#67e8f9] bg-clip-text text-transparent">
                  respects you
                </span>
                <span className="text-cyan-200">.</span>
              </h1>

              <p className="mt-6 max-w-xl text-[15px] leading-7 text-white/55 sm:text-lg sm:leading-8">
                African-founded and built for connection everywhere. Chat with
                the people who matter, find your communities, and decide how
                much of yourself to share.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/chat"
                  className="group inline-flex min-h-12 items-center gap-2.5 rounded-full bg-gradient-to-r from-[#eaf4ff] to-white px-6 py-3 text-sm font-semibold text-[#07101b] shadow-[0_10px_36px_-16px_rgba(103,180,255,0.75)] transition-all hover:-translate-y-0.5 hover:shadow-[0_15px_40px_-14px_rgba(103,180,255,0.8)] active:scale-[0.98]"
                >
                  Open web app
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                </Link>
                <Link
                  href="/download"
                  className="inline-flex min-h-12 items-center gap-2 rounded-full border border-white/15 bg-white/[0.035] px-6 py-3 text-sm font-semibold text-white/85 transition-all hover:border-white/25 hover:bg-white/[0.075] active:scale-[0.98]"
                >
                  Download
                </Link>
              </div>

              <p className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/35">
                <span>No phone number required</span>
                <span aria-hidden className="text-cyan-200/50">·</span>
                <span>Start in your browser</span>
                <span aria-hidden className="text-cyan-200/50">·</span>
                <span>Free core chat</span>
              </p>
            </div>

            <div className="relative flex min-h-[340px] items-center justify-center sm:min-h-[420px] lg:min-h-[500px]">
              <div
                aria-hidden
                className="landing-hero-orb absolute h-[260px] w-[260px] rounded-full bg-[radial-gradient(circle,rgba(47,123,255,0.34),rgba(34,211,238,0.11)_44%,transparent_72%)] blur-2xl sm:h-[360px] sm:w-[360px]"
              />
              <div aria-hidden className="absolute h-[290px] w-[290px] rounded-full border border-white/[0.07] sm:h-[390px] sm:w-[390px]" />
              <div aria-hidden className="absolute h-[230px] w-[230px] rounded-full border border-cyan-100/[0.08] sm:h-[320px] sm:w-[320px]" />
              <div className="flopram-mascot-stage relative z-10">
                <FlopMascot className="relative" />
              </div>
              <div className="absolute left-0 top-[5%] hidden rounded-full border border-white/10 bg-[#0a1220]/80 px-3.5 py-2 text-[11px] text-white/65 shadow-xl backdrop-blur-xl sm:block lg:left-2">
                <span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-cyan-300" />
                You choose what to share
              </div>
              <div className="absolute bottom-[13%] right-0 hidden rounded-full border border-white/10 bg-[#0a1220]/80 px-3.5 py-2 text-[11px] text-white/65 shadow-xl backdrop-blur-xl sm:block lg:right-0">
                One account, your devices
              </div>
              <span aria-hidden className="absolute right-[14%] top-[17%] h-2 w-2 rounded-full bg-cyan-200/70 shadow-[0_0_18px_rgba(103,232,249,0.9)]" />
              <span aria-hidden className="absolute bottom-[22%] left-[12%] h-1.5 w-1.5 rounded-full bg-brand-300/80 shadow-[0_0_16px_rgba(91,147,255,0.9)]" />
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- book */}
        <section id="inside" className="relative border-y border-white/[0.06] bg-white/[0.015] py-14 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <LandingReveal>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="landing-eyebrow">Real product, real screens</p>
                  <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                    Take a closer look.
                  </h2>
                </div>
                <p className="max-w-sm text-sm leading-relaxed text-white/45">
                  Screens captured from the running app. Drag a page, use the
                  controls, or let the book turn while you explore.
                </p>
              </div>

              <div className="mt-8 sm:mt-10">
                <FlopBook />
              </div>
            </LandingReveal>
          </div>
        </section>

        <LandingReveal>
          <FeatureShowcase />
        </LandingReveal>

        {/* ----------------------------------------------------------- platforms */}
        <section className="border-y border-white/[0.06] bg-white/[0.015]">
          <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:px-6">
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-white/30">
              Available on
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {PLATFORMS.map((platform) => (
                <Link
                  key={platform.id}
                  href="/download"
                  className="flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 transition-colors hover:border-white/20 hover:bg-white/[0.07]"
                >
                  <platform.icon className="h-3.5 w-3.5 text-white/60" />
                  <span className="text-xs font-medium text-white">{platform.label}</span>
                  <span className="text-[11px] text-white/30">{platform.sub}</span>
                </Link>
              ))}
            </div>
            <Link
              href="/download"
              className="text-xs text-white/40 transition-colors hover:text-white sm:ml-auto"
            >
              All downloads →
            </Link>
          </div>
        </section>

        {/* --------------------------------------------------------------- stats */}
        <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <LandingReveal>
            <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
              {STATS.map((stat) => (
                <div key={stat.label}>
                  <div className="bg-gradient-to-b from-white to-white/60 bg-clip-text text-2xl font-bold tracking-tight text-transparent">
                    {stat.value}
                  </div>
                  <div className="mt-1 text-xs leading-relaxed text-white/40">{stat.label}</div>
                </div>
              ))}
            </div>
          </LandingReveal>
        </section>

        {/* ----------------------------------------------------------------- cta */}
        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 sm:pb-20">
          <LandingReveal>
          <div className="relative overflow-hidden rounded-3xl border border-white/[0.09] bg-gradient-to-br from-brand-600/20 via-[#10203b]/60 to-cyan-600/[0.09] px-6 py-12 text-center shadow-[0_30px_90px_-65px_rgba(47,123,255,0.9)] sm:px-12">
            <div
              aria-hidden
              className="pointer-events-none absolute -left-16 -top-20 h-64 w-64 rounded-full bg-brand-500/25 blur-3xl"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute -bottom-24 -right-10 h-64 w-64 rounded-full bg-cyan-400/10 blur-3xl"
            />
            <h2 className="relative text-2xl font-semibold tracking-tight sm:text-3xl">
              Start in your browser. No download.
            </h2>
            <p className="relative mx-auto mt-2 max-w-md text-sm leading-relaxed text-white/50">
              Pick a username, add an email, and you are in. Desktop and mobile
              builds are available if you want them.
            </p>
            <div className="relative mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/register"
                className="rounded-full bg-white px-6 py-3 text-sm font-semibold text-black transition-colors hover:bg-white/90"
              >
                Create an account
              </Link>
              <Link
                href="/download"
                className="rounded-full border border-white/12 bg-white/[0.04] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/[0.08]"
              >
                Get the app
              </Link>
            </div>
          </div>
          </LandingReveal>
        </section>

        {/* -------------------------------------------------------------- footer */}
        <footer className="border-t border-white/[0.06]">
          <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex items-center gap-2.5">
              <Logo variant="icon" size="sm" />
              <span className="text-sm font-medium text-white/70">Flopram</span>
              <span className="text-xs text-white/25">{VERSION}</span>
            </div>
            <div className="flex flex-col gap-4 sm:items-end">
              <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-5 text-xs text-white/40">
                <Link href="/features" className="transition-colors hover:text-white">
                  Features
                </Link>
                <Link href="/download" className="transition-colors hover:text-white">
                  Download
                </Link>
                <Link href="/login" className="transition-colors hover:text-white">
                  Log in
                </Link>
                <Link href="/chat" className="transition-colors hover:text-white">
                  Open app
                </Link>
                <Link href="/about" className="transition-colors hover:text-white">About</Link>
                <Link href="/help" className="transition-colors hover:text-white">Help centre</Link>
                <Link href="/changelog" className="transition-colors hover:text-white">Changelog</Link>
                <Link href="/privacy" className="transition-colors hover:text-white">Privacy</Link>
              </nav>
              <nav aria-label="Official Flopram social media" className="flex flex-wrap items-center gap-4 text-xs text-white/45">
                <a href="https://www.instagram.com/officialflopram/" target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-white">Instagram</a>
                <a href="https://www.tiktok.com/@flopram" target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-white">TikTok</a>
                <a href="https://x.com/officialflopram" target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-white">X</a>
                <a href="https://youtube.com/@officialflopram" target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-white">YouTube</a>
              </nav>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
