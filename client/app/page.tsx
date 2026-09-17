"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Logo from "@/components/Logo";
import { useDeviceContext } from "@/context/DeviceContext";
import { Apple, Smartphone, Monitor, Terminal, Globe, Ghost, ShieldAlert, Lock, Phone, Megaphone, Banknote, MessageSquare, Building2, FlaskConical } from "lucide-react";

const PLATFORM_STRIP = [
  { id: "ios", label: "iOS", icon: Apple, sub: "PWA" },
  { id: "android", label: "Android", icon: Smartphone, sub: "Phone & Tablet" },
  { id: "windows", label: "Windows", icon: Monitor, sub: "10 / 11" },
  { id: "macos", label: "macOS", icon: Apple, sub: "Intel & Silicon" },
  { id: "linux", label: "Linux", icon: Terminal, sub: "AppImage • deb" },
  { id: "web", label: "Web", icon: Globe, sub: "No install" },
];

const BENTO = [
  { title: "Ghost Mode", desc: "Alias-masked rooms with random aliases. Reveal only if you choose.", icon: Ghost, span: "sm:col-span-2", grad: "from-violet-600/20 to-indigo-600/20" },
  { title: "Dark Chambers", desc: "Sealed chambers with expiring messages and alias-only identity.", icon: ShieldAlert, span: "", grad: "from-emerald-600/20 to-teal-600/20" },
  { title: "Privacy Controls", desc: "App lock, disappearing messages, and read controls you own.", icon: Lock, span: "", grad: "from-blue-600/20 to-cyan-600/20" },
  { title: "Voice & Video", desc: "WebRTC calls with hide-IP relay option.", icon: Phone, span: "", grad: "from-fuchsia-600/20 to-purple-600/20" },
  { title: "Channels & Communities", desc: "Broadcast to thousands or small groups. Follow, post, react.", icon: Megaphone, span: "sm:col-span-2", grad: "from-amber-600/20 to-orange-600/20" },
  { title: "Payments", desc: "In-chat tips and transfers.", icon: Banknote, span: "", grad: "from-green-600/20 to-emerald-600/20" },
];

const AUDIENCES = [
  {
    k: "everyday",
    title: "Everyday Users",
    icon: MessageSquare,
    points: ["Private 1:1 & group chats", "Disappearing messages & view-once", "Status & stories that expire"],
    cta: "Start chatting",
    href: "/register",
  },
  {
    k: "teams",
    title: "Teams & Businesses",
    icon: Building2,
    points: ["Communities + Channels for announcements", "Admin controls, invite links with expiry", "Business profile & verification"],
    cta: "For teams",
    href: "/features#teams",
  },
  {
    k: "tech",
    title: "Tech-Savvy",
    icon: FlaskConical,
    points: ["Ghost Mode & sealed chambers", "Integrity chain & honeypot labs", "App lock, expiring media, chat controls"],
    cta: "Explore labs",
    href: "/features#tech",
  },
];

const STATS = [
  { v: "3", l: "Platforms — web, mobile, desktop" },
  { v: "0", l: "Phone numbers required" },
  { v: "24h", l: "Status & story expiry" },
  { v: "Free", l: "Core chat, no paywall" },
];

const TESTIMONIALS = [
  { q: "Flopram feels like Signal with superpowers. Ghost Mode is genius.", a: "Alex • Designer" },
  { q: "We moved our team from Slack. Channels + disappearing messages = perfect.", a: "Priya • Startup COO" },
  { q: "Finally a chat that respects privacy and still ships features fast.", a: "Marcus • Security researcher" },
];

function Nav() {
  return (
    <div className="sticky top-0 z-30 bg-[#050508]/70 backdrop-blur-xl border-b border-white/[0.06]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5">
          <Logo variant="icon" size="sm" />
          <span className="font-semibold tracking-tight text-white">Flopram</span>
        </Link>
        <div className="hidden sm:flex items-center gap-6 text-sm">
          <Link href="/features" className="text-white/60 hover:text-white transition-colors">Features</Link>
          <Link href="/download" className="text-white/60 hover:text-white transition-colors">Download</Link>
          <Link href="/login" className="text-white/60 hover:text-white transition-colors">Log in</Link>
          <Link href="/chat" className="px-4 py-1.5 rounded-full bg-white text-black text-xs font-medium hover:bg-white/90 transition-colors">Open App</Link>
        </div>
        <Link href="/download" className="sm:hidden px-3 py-1.5 rounded-full bg-white text-black text-xs font-medium">Download</Link>
      </div>
    </div>
  );
}

export default function Home() {
  const router = useRouter();
  const { isNative } = useDeviceContext();

  // Installed apps (Tauri desktop, Capacitor mobile) are messaging apps
  // from first launch — show sign-up first, then onboarding, never the marketing landing.
  useEffect(() => {
    if (!isNative) return;
    const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
    if (!token) router.replace("/register");
    else router.replace("/chat");
  }, [isNative, router]);

  if (isNative) {
    return (
      <div className="h-full bg-[#050508] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-white/10 border-t-emerald-500 animate-spin" />
      </div>
    );
  }

  return (
    <div className="h-full overflow-hidden bg-[#050508] text-white flex flex-col">
      <Nav />
      <div className="flex-1 overflow-y-auto overscroll-contain">

      {/* Hero */}
      <div className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-violet-600/20 via-indigo-600/10 to-blue-600/20 pointer-events-none" />
        <div className="absolute -top-24 -right-24 w-[520px] h-[520px] bg-gradient-to-br from-purple-600/30 to-blue-600/30 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-[520px] h-[520px] bg-gradient-to-br from-emerald-600/20 to-teal-600/20 rounded-full blur-3xl pointer-events-none" />
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-20 relative">
          <div className="grid lg:grid-cols-2 gap-8 items-center">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.06] border border-white/10 text-xs text-white/60">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" /> v3.5.0 • Private by design
              </div>
              <h1 className="text-4xl sm:text-5xl font-bold tracking-tight mt-4 leading-[0.95]">
                Chat that <span className="bg-gradient-to-r from-violet-400 via-indigo-400 to-blue-400 bg-clip-text text-transparent">respects you</span>
              </h1>
              <p className="text-white/50 text-base sm:text-lg mt-3 max-w-xl">Private messaging for everyone, teams, and the technically curious. One app on web, mobile, and desktop.</p>
              <div className="flex flex-wrap gap-3 mt-6">
                <Link href="/chat" className="px-6 py-2.5 rounded-full bg-white text-black text-sm font-medium hover:bg-white/90 transition-all hover:scale-[1.02] active:scale-[0.98]">Open Web App →</Link>
                <Link href="/download" className="px-6 py-2.5 rounded-full bg-white/[0.06] border border-white/10 text-white text-sm font-medium hover:bg-white/10 hover:scale-[1.02] transition-all">Download ↓</Link>
              </div>
              <p className="text-white/30 text-xs mt-3">No phone number required • Free forever</p>
            </div>
            <div className="relative lg:h-[380px] flex items-center justify-center">
              <div className="w-full max-w-[420px] rounded-[24px] bg-white/[0.04] border border-white/[0.08] backdrop-blur-xl shadow-2xl p-3">
                <div className="rounded-2xl bg-[#0a0a0f] border border-white/10 overflow-hidden">
                  <div className="h-9 flex items-center gap-1.5 px-3 border-b border-white/[0.06] bg-white/[0.02]">
                    <span className="w-3 h-3 rounded-full bg-red-500/80" /><span className="w-3 h-3 rounded-full bg-yellow-500/80" /><span className="w-3 h-3 rounded-full bg-green-500/80" />
                    <span className="ml-2 text-white/30 text-xs font-mono">flopram.com/chat</span>
                  </div>
                  <div className="p-4 space-y-3">
                    <div className="flex gap-2"><div className="w-8 h-8 rounded-full bg-gradient-to-br from-violet-600 to-indigo-600" /><div className="flex-1"><div className="h-3 w-24 bg-white/10 rounded-full" /><div className="h-2 w-40 bg-white/[0.06] rounded-full mt-1.5" /></div></div>
                    <div className="bg-white text-black rounded-2xl rounded-br-md px-3 py-2 text-sm ml-8">Hey, Ghost Mode tonight?</div>
                    <div className="bg-white/[0.06] border border-white/10 rounded-2xl rounded-bl-md px-3 py-2 text-sm mr-8 text-white/90">Sealed. Expiring. You in?</div>
                    <div className="flex gap-1.5 ml-8"><span className="px-2 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/20 text-emerald-300 text-[11px]">Private ✓</span><span className="px-2 py-1 rounded-full bg-violet-500/15 border border-violet-500/20 text-violet-300 text-[11px]">Ghost</span></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 6-platform strip */}
      <div className="border-y border-white/[0.06] bg-white/[0.02] backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-2 overflow-x-auto scrollbar-none">
          <span className="text-white/30 text-xs whitespace-nowrap mr-2">Available on</span>
          {PLATFORM_STRIP.map((p) => (
            <Link key={p.id} href="/download" className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.06] hover:bg-white/[0.08] hover:border-white/10 transition-colors shrink-0">
              <p.icon className="w-4 h-4" /><span className="text-white text-xs font-medium">{p.label}</span><span className="text-white/30 text-[11px] hidden sm:inline">{p.sub}</span>
            </Link>
          ))}
          <Link href="/download" className="ml-auto hidden sm:inline text-white/40 text-xs hover:text-white whitespace-nowrap">All downloads →</Link>
        </div>
      </div>

      {/* Bento grid */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 w-full">
        <div className="flex items-baseline justify-between">
          <h2 className="text-xl font-semibold">Everything you need to chat</h2>
          <Link href="/features" className="text-white/40 text-xs hover:text-white">View all features →</Link>
        </div>
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 auto-rows-[140px]">
          {BENTO.map((b) => (
            <div key={b.title} className={`${b.span} rounded-2xl bg-gradient-to-br ${b.grad} border border-white/[0.06] backdrop-blur-xl p-4 flex flex-col hover:bg-white/[0.04] transition-colors relative overflow-hidden group`}>
              <div className="absolute inset-0 bg-white/[0.02] opacity-0 group-hover:opacity-100 transition-opacity" />
              <div className="text-lg"><b.icon className="w-6 h-6" /></div>
              <h3 className="font-medium mt-1 text-sm">{b.title}</h3>
              <p className="text-white/40 text-xs mt-1 leading-relaxed">{b.desc}</p>
              <span className="mt-auto text-white/20 text-[11px] group-hover:text-white/40">Learn more →</span>
            </div>
          ))}
        </div>
      </div>

      {/* Audience cards */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pb-10 w-full">
        <h2 className="text-xl font-semibold">Built for everyone</h2>
        <p className="text-white/40 text-sm mt-1">Three audiences, one polished experience.</p>
        <div className="mt-4 grid sm:grid-cols-3 gap-4">
          {AUDIENCES.map((a) => (
            <div key={a.k} className="rounded-2xl bg-white/[0.04] border border-white/[0.06] backdrop-blur-xl p-5 flex flex-col hover:bg-white/[0.06] transition-colors">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600 flex items-center justify-center"><a.icon className="w-5 h-5" /></div>
              <h3 className="font-semibold mt-3">{a.title}</h3>
              <ul className="mt-2 space-y-1.5 flex-1">
                {a.points.map((p) => (
                  <li key={p} className="flex gap-1.5 text-white/50 text-xs leading-relaxed"><span className="text-emerald-400 mt-0.5">✓</span>{p}</li>
                ))}
              </ul>
              <Link href={a.href} className="mt-4 inline-flex items-center justify-center px-4 py-2 rounded-xl bg-white text-black text-xs font-medium hover:bg-white/90 transition-colors">{a.cta} →</Link>
            </div>
          ))}
        </div>
      </div>

      {/* Stats bar */}
      <div className="border-y border-white/[0.06] bg-gradient-to-r from-violet-600/10 via-indigo-600/10 to-blue-600/10 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
          {STATS.map((s) => (
            <div key={s.l}><div className="text-xl font-bold bg-gradient-to-r from-white to-white/70 bg-clip-text text-transparent">{s.v}</div><div className="text-white/40 text-xs mt-0.5">{s.l}</div></div>
          ))}
        </div>
      </div>

      {/* Testimonials */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 w-full">
        <h2 className="text-xl font-semibold text-center">Loved by teams and individuals</h2>
        <div className="mt-6 grid sm:grid-cols-3 gap-4">
          {TESTIMONIALS.map((t) => (
            <div key={t.a} className="rounded-2xl bg-white/[0.04] border border-white/[0.06] backdrop-blur-xl p-5">
              <p className="text-white/80 text-sm leading-relaxed">“{t.q}”</p>
              <p className="text-white/30 text-xs mt-3">— {t.a}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Footer CTA */}
      <div className="border-t border-white/[0.06] bg-white/[0.02]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-white/60 text-sm">Ready to try Flopram? <span className="text-white">Free • No phone required • v3.5.0</span></p>
          <div className="flex gap-2">
            <Link href="/download" className="px-5 py-2 rounded-full bg-white text-black text-sm font-medium hover:bg-white/90">Download</Link>
            <Link href="/features" className="px-5 py-2 rounded-full bg-white/[0.06] border border-white/10 text-white text-sm hover:bg-white/10">See features</Link>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}
