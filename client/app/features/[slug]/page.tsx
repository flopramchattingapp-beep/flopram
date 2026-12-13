import type { Metadata } from "next";
import Link from "next/link";
import Logo from "@/components/Logo";

const topics = {
  messaging: {
    title: "Messaging on Flopram",
    description: "Learn about one-to-one and group conversations on Flopram.",
    intro: "Flopram brings direct and group conversations into one communication space, with a composer designed for everyday messages and shared media.",
    sections: [
      ["Direct and group conversations","Start a one-to-one conversation or participate in a group where the feature is available to your account."],
      ["Media and rich messages","Depending on the current app version, the composer may offer media, attachments, emoji, GIFs, stickers and link previews."],
      ["Message states and controls","Delivery indicators, read states, replies and other controls can vary by conversation and release. Check the message interface for the state shown."],
      ["Good messaging habits","Check recipients before sending sensitive information, and avoid sharing passwords or verification codes in chat."],
    ],
  },
  calls: {
    title: "Voice and video calls on Flopram",
    description: "Understand voice and video calling on Flopram and device permissions.",
    intro: "Flopram includes voice and video calling experiences intended to make conversations more immediate. Availability and call quality depend on the app release, device, permissions and network.",
    sections: [
      ["Before a call","Use a stable network and confirm your microphone and camera permissions when prompted."],
      ["During a call","Use the in-call controls available in your current app version to manage microphone and camera access."],
      ["Troubleshooting","If a call does not connect, check connectivity, update the app, review permissions and try again. Some networks may restrict real-time calling traffic."],
      ["Privacy reminder","Do not assume every call is end-to-end encrypted or that network metadata is hidden. Consult the in-app security details for the specific call feature."],
    ],
  },
  communities: {
    title: "Communities and channels on Flopram",
    description: "Discover how Flopram brings groups and community announcements together.",
    intro: "Communities help people gather around shared interests. Related group and channel experiences can organize conversations and announcements in one place.",
    sections: [
      ["Groups","Use group conversations for member discussions where enabled."],
      ["Channels and announcements","Channel-style spaces can be used to share updates with followers. Available publishing and reaction controls depend on the release."],
      ["Invites and membership","Only join links and membership options displayed in the app should be treated as active. Check who created an invite before joining."],
      ["Community safety","Review a community's purpose and audience before posting. Report or leave spaces that violate your expectations or applicable rules."],
    ],
  },
  statuses: {
    title: "Statuses and sharing on Flopram",
    description: "Learn about status updates, audiences, views and replies on Flopram.",
    intro: "Statuses let people share short-lived moments and updates beyond a direct conversation. Audience and interaction controls depend on the feature version available to you.",
    sections: [
      ["Share an update","Create a status from the Updates or Status area in the app when the feature is available."],
      ["Choose your audience","Review the audience selector before publishing. Do not assume a status is private unless the selected audience confirms it."],
      ["Views, likes and replies","Viewer lists, reactions, replies and group-status controls may differ by release and status type."],
      ["Share thoughtfully","Avoid posting sensitive personal information. Remember that recipients may capture or share content outside the app."],
    ],
  },
  "ai-explore": {
    title: "AI and Explore on Flopram",
    description: "Explore discovery and AI-assisted experiences within Flopram.",
    intro: "Flopram's Explore area brings discovery tools together, with AI experiences available within the broader product rather than defining the whole platform.",
    sections: [
      ["Explore","Use the Explore area to find discovery and content experiences exposed by your current app version."],
      ["AI tools","AI-powered tools may be available from within the app. Their availability and outputs can change as the product evolves."],
      ["Use good judgement","AI-generated information can be incomplete or incorrect. Verify important claims before acting on them."],
      ["Data awareness","Do not submit passwords, payment credentials or highly sensitive personal information to AI tools unless the feature's privacy terms explicitly support that use."],
    ],
  },
  privacy: {
    title: "Privacy and account controls on Flopram",
    description: "Explore privacy-aware practices and account controls in Flopram.",
    intro: "Privacy is shaped by the controls available in each part of the product. Review the audience, membership and permission settings before sharing.",
    sections: [
      ["Account security","Use a unique password and protect the email account associated with your Flopram login."],
      ["Permissions","Grant camera, microphone and notification permissions only when you want to use the related capability."],
      ["Visibility","Review status audiences, community membership and profile visibility before publishing information."],
      ["Encryption scope","Do not assume every chat, call, backup or AI interaction is end-to-end encrypted. Consult the specific in-app security information."],
    ],
  },
} as const;

type TopicSlug = keyof typeof topics;
export const dynamicParams = false;
export function generateStaticParams() { return Object.keys(topics).map((slug) => ({ slug })); }
export function generateMetadata({ params }: { params: { slug: string } }): Metadata {
  const topic = topics[params.slug as TopicSlug];
  if (!topic) return { title: "Flopram Features" };
  return {
    title: topic.title,
    description: topic.description,
    alternates: { canonical: `/features/${params.slug}` },
    openGraph: { title: topic.title, description: topic.description, url: `https://flopram.vercel.app/features/${params.slug}`, siteName: "Flopram", type: "article" },
  };
}

export default function FeatureDetailPage({ params }: { params: { slug: string } }) {
  const topic = topics[params.slug as TopicSlug];
  if (!topic) return null;
  return <main className="min-h-screen bg-[#05060a] text-white">
    <header className="border-b border-white/10"><div className="mx-auto flex max-w-4xl items-center justify-between px-5 py-4"><Link href="/" className="flex items-center gap-2"><Logo variant="icon" size="sm"/><span className="font-semibold">Flopram</span></Link><Link href="/features" className="text-sm text-white/65 hover:text-white">All features</Link></div></header>
    <article className="mx-auto max-w-4xl px-5 py-14 sm:py-20"><p className="text-xs font-semibold uppercase tracking-[.2em] text-cyan-300">Flopram feature guide</p><h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">{topic.title}</h1><p className="mt-5 max-w-3xl text-lg leading-8 text-white/65">{topic.intro}</p><div className="mt-10 space-y-4">{topic.sections.map(([heading,body])=><section key={heading} className="rounded-2xl border border-white/10 bg-white/[.035] p-6"><h2 className="text-lg font-semibold">{heading}</h2><p className="mt-2 text-sm leading-7 text-white/60">{body}</p></section>)}</div><div className="mt-10 flex flex-wrap gap-3"><Link href="/features" className="rounded-full bg-white px-5 py-3 text-sm font-semibold text-black">All features</Link><Link href="/help" className="rounded-full border border-white/15 px-5 py-3 text-sm">Get help</Link><Link href="/download" className="rounded-full border border-white/15 px-5 py-3 text-sm">Download Flopram</Link></div></article>
  </main>;
}
