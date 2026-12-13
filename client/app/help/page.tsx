import type { Metadata } from "next";
import Link from "next/link";
import Logo from "@/components/Logo";

export const metadata: Metadata = {
  title: "Flopram Help Centre — Guides and FAQs",
  description: "Find help getting started with Flopram, accounts, messaging, calls, communities, statuses, downloads and troubleshooting.",
  alternates: { canonical: "/help" },
  openGraph: { title: "Flopram Help Centre", description: "Guides and answers for using Flopram.", url: "https://flopram.vercel.app/help", siteName: "Flopram", type: "website" },
};

const faqs = [
["How do I get started?","Open the Flopram web app, create an account or sign in, then use the app navigation to open chats and other available areas."],
["Do I need to install an app?","No. You can start in a supported web browser. Android downloads are listed on the Download page when a build is published."],
["How do I send a message?","Open a conversation, enter your message in the composer and use the send control. Available attachments and media options may depend on your app version."],
["How do I make a voice or video call?","Open a conversation and use the call controls if calling is enabled for your account, device and current release. Allow microphone or camera access when your browser or Android asks."],
["How do statuses work?","Statuses let you share updates with an audience. Available audience, viewer, reaction and reply controls depend on the current release."],
["Where can I find communities?","Open Communities from the app navigation when it is available to your account. Community discovery and invite options may differ by release."],
["An update will not install. What should I check?","Confirm that the download completed, that the device has enough free space, and that Android allows installation from the browser you used. Only install APKs from the official Flopram domain."],
["Where can I report a problem?","Use the support or feedback route presented inside the app, if available. Include your app version, device and a short description; never send passwords or verification codes."],
];

export default function HelpPage(){return <main className="min-h-screen bg-[#05060a] text-white"><header className="border-b border-white/10"><div className="mx-auto flex max-w-4xl items-center justify-between px-5 py-4"><Link href="/" className="flex items-center gap-2"><Logo variant="icon" size="sm"/><span className="font-semibold">Flopram</span></Link><Link href="/download" className="text-sm text-white/65 hover:text-white">Downloads</Link></div></header><article className="mx-auto max-w-4xl px-5 py-14"><p className="text-xs font-semibold uppercase tracking-[.2em] text-cyan-300">Support</p><h1 className="mt-3 text-4xl font-semibold sm:text-5xl">Flopram Help Centre</h1><p className="mt-4 max-w-2xl leading-7 text-white/60">Quick guidance for getting started and finding your way around Flopram. Instructions may change as features are updated.</p><div className="mt-10 space-y-3">{faqs.map(([q,a])=><section key={q} className="rounded-2xl border border-white/10 bg-white/[.035] p-5"><h2 className="font-semibold">{q}</h2><p className="mt-2 text-sm leading-6 text-white/60">{a}</p></section>)}</div><p className="mt-10 text-sm text-white/55">Still need help? Open the <Link className="text-cyan-300 underline" href="/chat">Flopram app</Link> or review the <Link className="text-cyan-300 underline" href="/features">feature guide</Link>.</p></article></main>}
