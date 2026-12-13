"use client";

import Link from "next/link";
import {
  MessageCircle, Lock, Camera, Ghost, Phone, Building2, Users, Megaphone,
  Link2, BadgeCheck, FlaskConical, EyeOff, ShieldCheck, Bug, Zap,
  type LucideIcon,
} from "lucide-react";
import Logo from "@/components/Logo";
import { useState } from "react";

type Audience = "everyday" | "teams" | "tech";
const FEATURES: Record<Audience, { title: string; icon: LucideIcon; items: { t: string; d: string; icon: LucideIcon }[] }> = {
  everyday: {
    title: "Everyday Users",
    icon: MessageCircle,
    items: [
      { t: "Private chats", d: "1:1 and groups, disappearing messages, view-once media.", icon: Lock },
      { t: "Status & Stories", d: "Share moments that expire in 24h, with viewers list.", icon: Camera },
      { t: "Ghost Mode", d: "Privacy-focused room experiences. Availability and controls depend on the current release.", icon: Ghost },
      { t: "Voice & Video", d: "Connect through voice and video calling where calling is available for your account and device.", icon: Phone },
    ],
  },
  teams: {
    title: "Teams & Businesses",
    icon: Building2,
    items: [
      { t: "Communities", d: "Bring people together in group and community spaces where these features are enabled.", icon: Users },
      { t: "Channels", d: "Follow announcement spaces where available; publishing and reaction controls depend on the channel.", icon: Megaphone },
      { t: "Admin & Invites", d: "Use the invite links and membership controls provided by the community you are joining.", icon: Link2 },
      { t: "Business profile", d: "Business profile and catalogue tools may be available in supported account experiences.", icon: BadgeCheck },
    ],
  },
  tech: {
    title: "Tech-Savvy",
    icon: FlaskConical,
    items: [
      { t: "Privacy-focused rooms", d: "Explore room privacy options where enabled. Check the current app before relying on anonymity or message expiry.", icon: EyeOff },
      { t: "Privacy & Security", d: "Use available privacy controls and review the security information for each feature. Do not assume every feature is end-to-end encrypted.", icon: ShieldCheck },
      { t: "Explore and discovery", d: "Discover tools and content surfaced in the current Flopram Explore experience.", icon: Bug },
      { t: "Evolving chat tools", d: "New conversation controls and experiments may vary by release and account.", icon: Zap },
    ],
  },
};

export default function FeaturesPage() {
  const [active, setActive] = useState<Audience>("everyday");

  return (
    <div className="min-h-screen bg-transparent text-white flex flex-col">
      <div className="sticky top-0 z-20 bg-[#050508]/70 backdrop-blur-xl border-b border-white/[0.06]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <Logo variant="icon" size="sm" />
            <span className="font-semibold tracking-tight">Flopram</span>
            <span className="hidden sm:inline text-white/30 text-xs ml-1">Features</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link href="/download" className="hidden sm:inline px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/10 text-white/60 text-xs hover:text-white">Download</Link>
            <Link href="/chat" className="px-4 py-1.5 rounded-full bg-white text-black text-xs font-medium hover:bg-white/90">Open App</Link>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 w-full">
        <div className="text-center max-w-2xl mx-auto">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">Flopram features for chats, communities and calls</h1>
          <p className="text-white/50 text-sm sm:text-base mt-2">Explore Flopram, an African-founded messaging app with private one-to-one and group chats, 24-hour status updates, voice and video calls, communities, channels and privacy-focused rooms.</p>
        </div>

        <nav aria-label="Feature guides" className="mx-auto mt-7 grid max-w-4xl grid-cols-2 gap-2 sm:grid-cols-3">
          {[
            ["Messaging", "/features/messaging"],
            ["Voice & video calls", "/features/calls"],
            ["Communities", "/features/communities"],
            ["Statuses", "/features/statuses"],
            ["AI & Explore", "/features/ai-explore"],
            ["Privacy & controls", "/features/privacy"],
          ].map(([label, href]) => <Link key={href} href={href} className="rounded-xl border border-white/10 bg-white/[.035] px-4 py-3 text-center text-xs text-white/70 transition hover:border-cyan-300/30 hover:text-white">{label}</Link>)}
        </nav>

        <div className="mt-6 flex justify-center gap-2">
          {(Object.keys(FEATURES) as Audience[]).map((k) => {
            const TabIcon = FEATURES[k].icon;
            return (
              <button
                key={k}
                onClick={() => setActive(k)}
                className={`px-4 py-1.5 rounded-full border text-xs font-medium transition-all flex items-center gap-1.5 ${active === k ? "bg-white text-black border-white shadow" : "bg-white/[0.04] border-white/[0.06] text-white/50 hover:bg-white/[0.08] hover:text-white"}`}
              >
                <TabIcon className="w-3.5 h-3.5" /> {FEATURES[k].title}
              </button>
            );
          })}
        </div>

        <div className="mt-8 grid sm:grid-cols-2 gap-3">
          {FEATURES[active].items.map((f) => {
            const ItemIcon = f.icon;
            return (
              <div key={f.t} className="rounded-2xl bg-white/[0.04] border border-white/[0.06] backdrop-blur-xl p-5 hover:bg-white/[0.06] transition-colors relative overflow-hidden group">
                <div className="absolute inset-0 bg-gradient-to-br from-violet-600/10 via-transparent to-blue-600/10 opacity-0 group-hover:opacity-100 transition-opacity" />
                <div className="relative">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600 flex items-center justify-center"><ItemIcon className="w-4 h-4 text-white" /></div>
                  <h3 className="font-medium mt-3 text-sm">{f.t}</h3>
                  <p className="text-white/40 text-xs mt-1 leading-relaxed">{f.d}</p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-8 rounded-2xl bg-gradient-to-br from-violet-600/20 via-indigo-600/15 to-blue-600/20 border border-white/[0.06] backdrop-blur-xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>
            <h3 className="font-semibold">All audiences, one polished app</h3>
            <p className="text-white/50 text-xs mt-1">Explore messaging, calls, statuses, communities and discovery across Flopram.</p>
          </div>
          <div className="flex gap-2">
            <Link href="/download" className="px-5 py-2 rounded-full bg-white text-black text-sm font-medium hover:bg-white/90">Download Flopram</Link>
            <Link href="/" className="px-5 py-2 rounded-full bg-white/[0.06] border border-white/10 text-white text-sm hover:bg-white/10">Back to Home</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
