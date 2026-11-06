"use client";

import { useState } from "react";
import {
  Bot,
  MessagesSquare,
  Radio,
  UsersRound,
  EyeOff,
  Phone,
  Sparkles,
  CircleDot,
  type LucideIcon,
} from "lucide-react";

type Story = {
  id: string;
  label: string;
  title: string;
  description: string;
  detail: string;
  icon: LucideIcon;
  accent: string;
  previewTitle: string;
  previewSubtitle: string;
  previewLines: string[];
};

const STORIES: Story[] = [
  {
    id: "chats",
    label: "Chats",
    title: "Make room for real conversations.",
    description:
      "Private one-to-one and group chats, with folders to keep the everyday easy to find.",
    detail: "One-to-one · Groups · Folders",
    icon: MessagesSquare,
    accent: "blue",
    previewTitle: "Your conversations",
    previewSubtitle: "A quieter place to catch up",
    previewLines: ["Maya · Voice note · 0:18", "Design circle · 3 new messages", "Saved for later · 2 chats"],
  },
  {
    id: "spaces",
    label: "Spaces",
    title: "A shared place for your people.",
    description:
      "Move between Communities, Channels and Updates from one Spaces view.",
    detail: "Communities · Channels · Updates",
    icon: CircleDot,
    accent: "cyan",
    previewTitle: "Your spaces",
    previewSubtitle: "Three ways to stay connected",
    previewLines: ["Communities · Find your people", "Channels · Follow what matters", "Updates · See what’s new"],
  },
  {
    id: "updates",
    label: "Status Updates",
    title: "Share a moment, then move on.",
    description:
      "Post status updates for your connections and browse recent updates in one place.",
    detail: "Personal updates · Group updates",
    icon: Sparkles,
    accent: "violet",
    previewTitle: "Recent updates",
    previewSubtitle: "The latest from your connections",
    previewLines: ["Your update · Add a moment", "Nia · Just now", "Studio team · 18 min ago"],
  },
  {
    id: "communities",
    label: "Communities",
    title: "Bring a group around what matters.",
    description:
      "Communities organize group conversations and their announcement spaces together.",
    detail: "Groups · Announcements · Discovery",
    icon: UsersRound,
    accent: "teal",
    previewTitle: "Community",
    previewSubtitle: "A place for your shared interests",
    previewLines: ["Design circle · 128 members", "General · Group conversation", "Announcements · 3 recent posts"],
  },
  {
    id: "ghost",
    label: "Ghost Mode",
    title: "Talk without bringing your profile in.",
    description:
      "Join alias-masked rooms. Your real name and photo stay out of the room; reveal an alias only if you choose.",
    detail: "Temporary aliases · Invite-only rooms",
    icon: EyeOff,
    accent: "indigo",
    previewTitle: "A room, under an alias",
    previewSubtitle: "Identity details stay outside this room",
    previewLines: ["Alias · Blue Heron", "Room · Invite only", "Messages · Ephemeral"],
  },
  {
    id: "ai",
    label: "AI Assistant",
    title: "A little help with the busywork.",
    description:
      "Ask Flopram AI to summarize a conversation, draft a reply, translate, find something, create a poll or organize messages.",
    detail: "Summaries · Drafts · Translation · Search",
    icon: Bot,
    accent: "sky",
    previewTitle: "Flopram AI",
    previewSubtitle: "Useful actions for your conversations",
    previewLines: ["Summarize a conversation", "Draft or translate a reply", "Find messages · Create a poll"],
  },
  {
    id: "calls",
    label: "Calls",
    title: "When a message isn’t enough.",
    description:
      "Start voice and video calls from Flopram, with an option to relay calls for additional IP privacy.",
    detail: "Voice calls · Video calls · Relay option",
    icon: Phone,
    accent: "blue",
    previewTitle: "Call Maya",
    previewSubtitle: "Choose how to connect",
    previewLines: ["Voice call · Start a conversation", "Video call · Meet face to face", "IP protection · Optional relay setting"],
  },
  {
    id: "channels",
    label: "Channels",
    title: "Follow a signal, not a crowded room.",
    description:
      "Discover and follow channels, or create one to share posts with your followers.",
    detail: "Discover · Follow · Publish",
    icon: Radio,
    accent: "cyan",
    previewTitle: "Following",
    previewSubtitle: "Updates from channels you chose",
    previewLines: ["Field notes · New post", "The local edit · 2 hours ago", "Your channel · Share an update"],
  },
];

export default function FeatureShowcase() {
  const [activeId, setActiveId] = useState(STORIES[0].id);
  const story = STORIES.find((item) => item.id === activeId) ?? STORIES[0];
  const Icon = story.icon;
  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % STORIES.length;
    if (event.key === "ArrowLeft") nextIndex = (index - 1 + STORIES.length) % STORIES.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = STORIES.length - 1;
    if (nextIndex === null) return;

    event.preventDefault();
    const nextStory = STORIES[nextIndex];
    setActiveId(nextStory.id);
    document.getElementById(`story-tab-${nextStory.id}`)?.focus();
  };

  return (
    <section
      id="explore"
      aria-labelledby="explore-title"
      className="relative overflow-hidden border-y border-white/[0.07] bg-[#080d18] py-16 sm:py-24"
    >
      <div aria-hidden className="landing-story-glow" />
      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:items-end">
          <div>
            <p className="landing-eyebrow">One connected experience</p>
            <h2 id="explore-title" className="mt-3 max-w-xl text-3xl font-semibold leading-tight tracking-[-0.035em] sm:text-4xl">
              Your conversations have room to grow.
            </h2>
          </div>
          <p className="max-w-xl text-sm leading-7 text-white/55 lg:justify-self-end">
            From a quiet one-to-one chat to the communities you build together,
            move through the ways you communicate without losing sight of what
            matters.
          </p>
        </div>

        <div className="mt-9 flex gap-2 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Explore Flopram features">
          {STORIES.map((item, index) => {
            const TabIcon = item.icon;
            const selected = item.id === activeId;
            return (
              <button
                key={item.id}
                id={`story-tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls="story-panel"
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveId(item.id)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
                className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
                  selected
                    ? "border-cyan-200/30 bg-cyan-100 text-[#07101b]"
                    : "border-white/10 bg-white/[0.035] text-white/60 hover:border-white/20 hover:text-white"
                }`}
              >
                <TabIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>

        <div
          id="story-panel"
          role="tabpanel"
          aria-labelledby={`story-tab-${story.id}`}
          tabIndex={0}
          className="landing-story-panel mt-5 grid overflow-hidden rounded-[1.75rem] border border-white/10 bg-[#0b1220] shadow-[0_35px_100px_-55px_rgba(47,123,255,0.55)] outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 lg:grid-cols-[0.9fr_1.1fr]"
        >
          <div className="flex flex-col justify-center p-6 sm:p-9 lg:p-11">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-cyan-200">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="mt-6 text-[11px] font-semibold uppercase tracking-[0.2em] text-cyan-200/75">
              {story.detail}
            </p>
            <h3 className="mt-3 text-2xl font-semibold leading-tight tracking-[-0.03em] sm:text-3xl">
              {story.title}
            </h3>
            <p className="mt-4 max-w-md text-sm leading-7 text-white/55">
              {story.description}
            </p>
            <p className="mt-6 text-[11px] text-white/30">
              Illustrative preview · Explore the feature in the app
            </p>
          </div>

          <div className={`landing-preview landing-preview-${story.accent} relative flex min-h-[300px] items-center justify-center overflow-hidden border-t border-white/[0.07] p-5 sm:min-h-[380px] sm:p-9 lg:border-l lg:border-t-0`}>
            <div aria-hidden className="landing-preview-orbit landing-preview-orbit-one" />
            <div aria-hidden className="landing-preview-orbit landing-preview-orbit-two" />
            <div className="landing-app-window relative z-10 w-full max-w-[410px] rounded-2xl border border-white/10 bg-[#080d18]/90 p-4 shadow-[0_28px_90px_-40px_rgba(0,0,0,0.9)] backdrop-blur-xl sm:p-5">
              <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-cyan-400 text-white">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold text-white">{story.previewTitle}</p>
                    <p className="mt-0.5 text-[10px] text-white/40">{story.previewSubtitle}</p>
                  </div>
                </div>
                <span aria-hidden className="flex gap-1">
                  <i className="h-1.5 w-1.5 rounded-full bg-white/20" />
                  <i className="h-1.5 w-1.5 rounded-full bg-white/20" />
                  <i className="h-1.5 w-1.5 rounded-full bg-white/20" />
                </span>
              </div>
              <div className="mt-4 space-y-2.5">
                {story.previewLines.map((line, index) => (
                  <div
                    key={line}
                    className={`flex items-center gap-3 rounded-xl border border-white/[0.055] px-3 py-3 transition-transform duration-300 hover:translate-x-1 ${
                      index === 0 ? "bg-white/[0.065]" : "bg-white/[0.025]"
                    }`}
                  >
                    <span className={`h-2 w-2 shrink-0 rounded-full ${index === 0 ? "bg-cyan-300" : "bg-white/20"}`} />
                    <span className="min-w-0 flex-1 truncate text-xs text-white/75">{line}</span>
                    {index === 0 && <span className="text-[9px] uppercase tracking-[0.15em] text-white/30">Open</span>}
                  </div>
                ))}
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3">
                <span className="text-[10px] text-white/30">Flopram · Your space, your pace</span>
                <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_10px_rgba(103,232,249,0.8)]" />
              </div>
            </div>
            <div className="landing-preview-note absolute bottom-4 right-5 hidden rounded-full border border-white/10 bg-[#090f1c]/80 px-3 py-1.5 text-[10px] text-white/50 backdrop-blur sm:block">
              Made for the way you connect
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
