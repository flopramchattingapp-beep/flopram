import type { Metadata } from "next";
import Link from "next/link";
import Logo from "@/components/Logo";

export const metadata: Metadata = {
  title: "About Flopram — Communication and Social Platform",
  description: "Learn about Flopram, an independently developed communication platform for messaging, voice and video calls, statuses, communities and discovery.",
  alternates: { canonical: "/about" },
  openGraph: { title: "About Flopram", description: "The story, purpose and product direction of Flopram.", url: "https://flopram.vercel.app/about", siteName: "Flopram", type: "website" },
};

export default function AboutPage() {
  return <main className="min-h-screen bg-[#05060a] text-white">
    <header className="border-b border-white/10"><div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4"><Link href="/" className="flex items-center gap-2"><Logo variant="icon" size="sm"/><span className="font-semibold">Flopram</span></Link><Link href="/features" className="text-sm text-white/65 hover:text-white">Explore features</Link></div></header>
    <article className="mx-auto max-w-4xl px-5 py-14 sm:py-20">
      <p className="text-xs font-semibold uppercase tracking-[.2em] text-cyan-300">About Flopram</p>
      <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-6xl">A place to connect, communicate and discover.</h1>
      <p className="mt-6 max-w-3xl text-lg leading-8 text-white/65">Flopram is an independently developed communication and social platform bringing conversations, communities and shared moments together across the web and mobile devices.</p>
      <div className="mt-12 grid gap-4 sm:grid-cols-2">
        {[
          ["Messaging","One-to-one and group conversations designed to make everyday communication straightforward."],
          ["Voice and video","Call experiences that bring people together beyond text."],
          ["Statuses and sharing","Share updates and moments, with audience controls and ways to respond."],
          ["Communities and channels","Bring people around shared interests, groups and announcements."],
          ["AI and Explore","Discover tools and content through the wider Flopram experience."],
          ["Mobile experiences","Use Flopram on the web and through its Android app distribution."],
        ].map(([title,body])=><section key={title} className="rounded-2xl border border-white/10 bg-white/[.035] p-6"><h2 className="text-lg font-semibold">{title}</h2><p className="mt-2 text-sm leading-6 text-white/55">{body}</p></section>)}
      </div>
      <section className="mt-12 border-t border-white/10 pt-8"><h2 className="text-2xl font-semibold">Our approach</h2><p className="mt-3 leading-7 text-white/60">We are building Flopram iteratively: shipping improvements, learning from use, and expanding the ways people can communicate. Feature availability can vary by platform and release; consult the in-app experience and current release notes for what is available today.</p></section>
      <div className="mt-10 flex flex-wrap gap-3"><Link href="/features" className="rounded-full bg-white px-5 py-3 text-sm font-semibold text-black">Explore features</Link><Link href="/download" className="rounded-full border border-white/15 px-5 py-3 text-sm">Get Flopram</Link><Link href="/help" className="rounded-full border border-white/15 px-5 py-3 text-sm">Help centre</Link></div>
    </article>
  </main>;
}
