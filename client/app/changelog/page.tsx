import type { Metadata } from "next";
import Link from "next/link";
import Logo from "@/components/Logo";

export const metadata: Metadata = {
  title: "Flopram Changelog — Product Updates",
  description: "Follow Flopram product updates, web improvements, Android preview releases and feature changes.",
  alternates: { canonical: "/changelog" },
  openGraph: { title: "Flopram Changelog", description: "Product updates and release notes for Flopram.", url: "https://flopram.vercel.app/changelog", siteName: "Flopram", type: "website" },
};

const entries = [
{version:"4.4.8",status:"Staging metadata",date:"12 December 2026",items:["Native Android preview metadata updated.","Preview package checksum and install guidance published."]},
{version:"4.4.6",status:"Previously published staging release",date:"9 December 2026",items:["Per-status audience controls.","Group status likes, views and mute controls.","Web dock with AI and Explore.","Communities, profiles and Explore improvements."]},
];

export default function ChangelogPage(){return <main className="min-h-screen bg-[#05060a] text-white"><header className="border-b border-white/10"><div className="mx-auto flex max-w-4xl items-center justify-between px-5 py-4"><Link href="/" className="flex items-center gap-2"><Logo variant="icon" size="sm"/><span className="font-semibold">Flopram</span></Link><Link href="/download" className="text-sm text-white/65 hover:text-white">Download</Link></div></header><article className="mx-auto max-w-4xl px-5 py-14"><p className="text-xs font-semibold uppercase tracking-[.2em] text-cyan-300">Product updates</p><h1 className="mt-3 text-4xl font-semibold sm:text-5xl">Flopram changelog</h1><p className="mt-4 max-w-2xl leading-7 text-white/60">A public record of selected product and release changes. Staging metadata is identified separately from general availability; an entry does not mean every feature is available to every user.</p><div className="mt-10 space-y-5">{entries.map(e=><section key={e.version} className="rounded-2xl border border-white/10 bg-white/[.035] p-6"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-2xl font-semibold">Version {e.version}</h2><span className="rounded-full border border-cyan-300/20 bg-cyan-300/10 px-3 py-1 text-xs text-cyan-200">{e.status}</span></div><p className="mt-2 text-xs text-white/40">{e.date}</p><ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-6 text-white/65">{e.items.map(i=><li key={i}>{i}</li>)}</ul></section>)}</div><p className="mt-10 text-sm text-white/55">For current Android preview information, see <Link href="/download" className="text-cyan-300 underline">Download Flopram</Link>.</p></article></main>}
