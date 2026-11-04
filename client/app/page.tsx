"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Logo from "@/components/Logo";
import FlopMascot from "@/components/landing/FlopMascot";
import FlopBook from "@/components/landing/FlopBook";
import { useDeviceContext } from "@/context/DeviceContext";
import {
  Apple,
  ArrowRight,
  Banknote,
  Ghost,
  Globe,
  Lock,
  Megaphone,
  Monitor,
  Phone,
  ShieldAlert,
  Smartphone,
} from "lucide-react";

const VERSION = "v3.5.0";

const PLATFORMS = [
  { id: "web", label: "Web", sub: "No install", icon: Globe },
  { id: "android", label: "Android", sub: "Phone & tablet", icon: Smartphone },
  { id: "windows", label: "Windows", sub: "10 / 11", icon: Monitor },
  { id: "ios", label: "iOS", sub: "Installable PWA", icon: Apple },
];

const CAPABILITIES = [
  {
    title: "Ghost Mode",
    desc: "Alias-masked rooms. Your real name and photo stay out of the conversation.",
    icon: Ghost,
  },
  {
    title: "Dark Chambers",
    desc: "Sealed rooms with real lifetimes — 24 hours, one hour, or fifteen minutes.",
    icon: ShieldAlert,
  },
  {
    title: "Privacy controls",
    desc: "App lock, disappearing messages, and read receipts you decide on.",
    icon: Lock,
  },
  {
    title: "Voice & video",
    desc: "WebRTC calls, with a relay option that keeps your IP out of the session.",
    icon: Phone,
  },
  {
    title: "Channels & communities",
    desc: "Broadcast to thousands or run a small group. Follow, post, react.",
    icon: Megaphone,
  },
  {
    title: "In-chat payments",
    desc: "Send a payment inside the conversation. Unconfigured providers stay closed.",
    icon: Banknote,
  },
];

const STATS = [
  { value: "3", label: "Platforms — web, mobile, desktop" },
  { value: "0", label: "Phone numbers required" },
  { value: "24h", label: "Status & story expiry" },
  { value: "Free", label: "Core chat, no paywall" },
];

function Nav() {
  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#05060a]/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <Logo variant="icon" size="sm" />
          <span className="font-semibold tracking-tight text-white">Flopram</span>
        </Link>

        <nav className="hidden items-center gap-7 text-sm sm:flex">
          <Link href="/features" className="text-white/55 transition-colors hover:text-white">
            Features
          </Link>
          <Link href="/download" className="text-white/55 transition-colors hover:text-white">
            Download
          </Link>
          <Link href="/login" className="text-white/55 transition-colors hover:text-white">
            Log in
          </Link>
          <Link
            href="/chat"
            className="rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-black transition-colors hover:bg-white/90"
          >
            Open app
          </Link>
        </nav>

        <Link
          href="/download"
          className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-black sm:hidden"
        >
          Download
        </Link>
      </div>
    </header>
  );
}

export default function Home() {
  const router = useRouter();
  const { isNative } = useDeviceContext();

  // Installed apps (Tauri desktop, Capacitor mobile) are messaging apps from
  // first launch — show sign-up first, then onboarding, never the marketing site.
  useEffect(() => {
    if (!isNative) return;
    const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
    if (!token) router.replace("/register");
    else router.replace("/chat");
  }, [isNative, router]);

  if (isNative) {
    return (
      <div className="flex h-full items-center justify-center bg-[#05060a]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/10 border-t-brand-500" />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[#05060a] text-white">
      <Nav />

      <div className="flex-1 overflow-y-auto overscroll-contain">
        {/* ---------------------------------------------------------------- hero */}
        <section className="relative overflow-hidden">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_15%_-10%,rgba(47,123,255,0.22),transparent_55%),radial-gradient(ellipse_at_85%_10%,rgba(52,211,153,0.10),transparent_50%)]"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-[0.35] [background-image:linear-gradient(rgba(255,255,255,0.04)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.04)_1px,transparent_1px)] [background-size:64px_64px] [mask-image:radial-gradient(ellipse_at_50%_0%,black,transparent_75%)]"
          />

          <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-[11px] text-white/60">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                {VERSION} · Web · Android · Windows
              </div>

              <h1 className="mt-5 text-[2.6rem] font-bold leading-[0.95] tracking-[-0.035em] sm:text-6xl lg:text-[4.25rem]">
                Chat that
                <br />
                <span className="bg-gradient-to-r from-brand-300 via-brand-400 to-emerald-300 bg-clip-text text-transparent">
                  respects you
                </span>
                .
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-white/50 sm:text-lg">
                Private messaging for everyday conversations, teams, and the
                technically curious. One account across web, mobile, and desktop.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/chat"
                  className="group inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-black transition-all hover:bg-white/90 active:scale-[0.98]"
                >
                  Open web app
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
                <Link
                  href="/download"
                  className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/[0.08]"
                >
                  Download
                </Link>
              </div>

              <p className="mt-4 text-xs text-white/30">
                No phone number required · free core · no card on sign-up
              </p>
            </div>

            <div className="relative flex items-center justify-center">
              <div
                aria-hidden
                className="absolute h-[300px] w-[300px] rounded-full bg-brand-500/25 blur-[70px] sm:h-[380px] sm:w-[380px]"
              />
              <FlopMascot className="relative" />
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- book */}
        <section className="relative border-y border-white/[0.06] bg-white/[0.015] py-14 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brand-300/80">
                  A look inside
                </p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                  Six screens from the running app
                </h2>
              </div>
              <p className="max-w-sm text-sm leading-relaxed text-white/40">
                Captured from the build you can sign into — not renders. Drag a
                page, or let it turn on its own.
              </p>
            </div>

            <div className="mt-8 sm:mt-10">
              <FlopBook />
            </div>
          </div>
        </section>

        {/* --------------------------------------------------------- capabilities */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            What you actually get
          </h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-white/40">
            Every item below ships in the current build. No roadmap promises.
          </p>

          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {CAPABILITIES.map((item) => (
              <div
                key={item.title}
                className="group rounded-2xl border border-white/[0.07] bg-white/[0.025] p-5 transition-colors hover:border-white/[0.14] hover:bg-white/[0.04]"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-gradient-to-br from-brand-500/25 to-brand-700/10 text-brand-300">
                  <item.icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-sm font-semibold tracking-tight">{item.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-white/45">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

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
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            {STATS.map((stat) => (
              <div key={stat.label}>
                <div className="bg-gradient-to-b from-white to-white/60 bg-clip-text text-2xl font-bold tracking-tight text-transparent">
                  {stat.value}
                </div>
                <div className="mt-1 text-xs leading-relaxed text-white/35">{stat.label}</div>
              </div>
            ))}
          </div>
        </section>

        {/* ----------------------------------------------------------------- cta */}
        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 sm:pb-20">
          <div className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-gradient-to-br from-brand-600/20 via-brand-700/10 to-emerald-600/10 px-6 py-12 text-center sm:px-12">
            <div
              aria-hidden
              className="pointer-events-none absolute -left-16 -top-20 h-64 w-64 rounded-full bg-brand-500/25 blur-3xl"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute -bottom-24 -right-10 h-64 w-64 rounded-full bg-emerald-500/15 blur-3xl"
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
        </section>

        {/* -------------------------------------------------------------- footer */}
        <footer className="border-t border-white/[0.06]">
          <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex items-center gap-2.5">
              <Logo variant="icon" size="sm" />
              <span className="text-sm font-medium text-white/70">Flopram</span>
              <span className="text-xs text-white/25">{VERSION}</span>
            </div>
            <nav className="flex flex-wrap items-center gap-5 text-xs text-white/40">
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
            </nav>
          </div>
        </footer>
      </div>
    </div>
  );
}
