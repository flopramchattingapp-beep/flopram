"use client";

import { useState, type ReactNode } from "react";
import {
  House,
  MessageCircle,
  Users,
  User,
  Phone,
  Plus,
  Search,
  Smile,
  Send,
  Sparkles,
  Check,
} from "lucide-react";
import FlopramBackground from "@/components/ui/FlopramBackground";
import FlopramButton from "@/components/ui/FlopramButton";
import IconButton from "@/components/ui/IconButton";
import SearchField from "@/components/ui/SearchField";
import FilterChip from "@/components/ui/FilterChip";
import FlopramAvatar from "@/components/ui/FlopramAvatar";
import Divider from "@/components/ui/Divider";
import Modal from "@/components/ui/Modal";
import BottomSheet from "@/components/ui/BottomSheet";
import FloatingDock from "@/components/ui/FloatingDock";
import PageTransition from "@/components/ui/PageTransition";
import { Skeleton, SkeletonText, SkeletonAvatar } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ToastProvider";

function Section({ index, title, hint, children }: { index: string; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-3xl glass p-5 sm:p-6 shadow-card">
      <div className="flex items-baseline gap-3 mb-1">
        <span className="text-[11px] font-mono text-emerald-400/80">{index}</span>
        <h2 className="text-h3 text-white">{title}</h2>
      </div>
      {hint && <p className="text-body-sm text-white/40 mb-4">{hint}</p>}
      <div className={!hint ? "mt-4" : ""}>{children}</div>
    </section>
  );
}

const SWATCHES: { name: string; cls: string }[] = [
  { name: "abyss", cls: "bg-abyss" },
  { name: "ink-950", cls: "bg-ink-950" },
  { name: "ink-900", cls: "bg-ink-900" },
  { name: "ink-800", cls: "bg-ink-800" },
  { name: "brand-500", cls: "bg-brand-500" },
  { name: "accent-violet", cls: "bg-accent-violet" },
  { name: "accent-cyan", cls: "bg-accent-cyan" },
  { name: "accent-green", cls: "bg-accent-green" },
  { name: "accent-gold", cls: "bg-accent-gold" },
  { name: "success", cls: "bg-success" },
  { name: "warning", cls: "bg-warning" },
  { name: "danger", cls: "bg-danger" },
];

const DOCK_ITEMS = [
  { id: "home", label: "Home", Icon: House },
  { id: "chats", label: "Chats", Icon: MessageCircle, badge: "3" },
  { id: "spaces", label: "Spaces", Icon: Users },
  { id: "you", label: "You", Icon: User },
];

export default function DesignShowcasePage() {
  const [query, setQuery] = useState("");
  const [chip, setChip] = useState("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [dockTab, setDockTab] = useState("chats");
  const [transitionTab, setTransitionTab] = useState("one");
  const { addToast } = useToast();

  return (
    <FlopramBackground>
      <div className="h-full flex flex-col">
        <header className="flex-shrink-0 px-4 sm:px-6 pt-6 pb-4 max-w-3xl mx-auto w-full">
          <p className="text-micro text-emerald-400 font-mono tracking-widest uppercase">Flopram · Visual engine · Phase 1</p>
          <h1 className="text-display text-white mt-1">Design primitives</h1>
          <p className="text-body text-white/50 mt-1">
            The global foundation every screen is built from. Nothing here is page-specific.
          </p>
        </header>

        <main className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 pb-16">
          <div className="max-w-3xl mx-auto space-y-4">
            <Section index="01" title="Color tokens" hint="Deep navy/ink scale, aurora accents, semantic states, mist text ramp.">
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                {SWATCHES.map((s) => (
                  <div key={s.name} className="flex flex-col items-center gap-1.5">
                    <span className={`w-full h-12 rounded-xl border border-white/10 ${s.cls}`} />
                    <span className="text-micro text-white/40 font-mono">{s.name}</span>
                  </div>
                ))}
              </div>
            </Section>

            <Section index="02" title="Typography tokens" hint="Display → micro scale, tight tracking on headings.">
              <div className="space-y-2">
                <p className="text-display text-white">Display 32</p>
                <p className="text-h1 text-white">Heading 1 · 24</p>
                <p className="text-h2 text-white">Heading 2 · 20</p>
                <p className="text-h3 text-white">Heading 3 · 17</p>
                <p className="text-body text-white/80">Body 14 — the quick brown fox jumps over the lazy dog.</p>
                <p className="text-body-sm text-white/50">Body small 13 — secondary information and previews.</p>
                <p className="text-caption text-white/40">Caption 12 — timestamps and metadata.</p>
                <p className="text-micro text-white/30">MICRO 11 — eyebrows and counters.</p>
                <p className="text-mono font-mono text-emerald-400/80">mono 11 — ids, versions, hashes</p>
              </div>
            </Section>

            <Section index="03–05" title="Spacing · Radius · Shadows" hint="4pt spacing grid; xs→4xl + pill radii; card/pop/dock/glow elevations.">
              <div className="rounded-4xl bg-brand-500/10 border border-brand-400/25 px-4 py-2.5 mb-4 text-caption text-brand-300">
                rounded-4xl (2rem) — hero cards and feature panels
              </div>
              <div className="flex flex-wrap items-end gap-2 mb-4">
                {[6, 8, 12, 16, 20, 24, 32].map((r) => (
                  <div key={r} className="flex flex-col items-center gap-1">
                    <span className="w-10 h-10 bg-brand-500/25 border border-brand-400/40" style={{ borderRadius: r }} />
                    <span className="text-micro text-white/40 font-mono">{r}</span>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <div className="rounded-2xl bg-white/[0.04] border border-white/[0.06] p-3 shadow-card text-caption text-white/60">shadow-card</div>
                <div className="rounded-2xl bg-white/[0.04] border border-white/[0.06] p-3 shadow-pop text-caption text-white/60">shadow-pop</div>
                <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/25 p-3 shadow-glow-emerald-soft text-caption text-emerald-200">glow-emerald</div>
                <div className="rounded-2xl bg-violet-500/10 border border-violet-500/25 p-3 shadow-glow-violet-soft text-caption text-violet-200">glow-violet</div>
                <div className="rounded-2xl bg-brand-500/10 border border-brand-500/25 p-3 shadow-glow-soft text-caption text-brand-300">glow-soft</div>
                <div className="rounded-2xl bg-cyan-500/10 border border-cyan-500/25 p-3 shadow-glow-cyan text-caption text-cyan-200">glow-cyan</div>
              </div>
            </Section>

            <Section index="06–07" title="Glass surfaces" hint="Frosted layers with hairline top-light. Subtle / default / strong.">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="glass-subtle rounded-2xl p-4 text-caption text-white/60">glass-subtle — quiet rows</div>
                <div className="glass rounded-2xl p-4 text-caption text-white/70">glass — cards &amp; sheets</div>
                <div className="glass-strong rounded-2xl p-4 text-caption text-white/80">glass-strong — modals &amp; dock</div>
              </div>
            </Section>

            <Section index="08" title="Background system" hint="This whole page sits on it: aurora washes + grain + vignette over abyss. Never flat black.">
              <div className="flex flex-wrap gap-2">
                <span className="text-caption text-white/50 rounded-full bg-white/[0.05] border border-white/10 px-3 py-1.5">flopram-bg (this page)</span>
                <span className="text-caption text-white/50 rounded-full bg-white/[0.05] border border-white/10 px-3 py-1.5">flopram-bg-subtle (dense screens)</span>
                <span className="text-caption text-white/50 rounded-full bg-white/[0.05] border border-white/10 px-3 py-1.5">flopram-noise + flopram-vignette</span>
              </div>
            </Section>

            <Section index="09" title="Buttons" hint="Pill actions, one motion language, built-in loading.">
              <div className="flex flex-wrap gap-2">
                <FlopramButton variant="primary">Primary</FlopramButton>
                <FlopramButton variant="accent">Accent</FlopramButton>
                <FlopramButton variant="secondary">Secondary</FlopramButton>
                <FlopramButton variant="ghost">Ghost</FlopramButton>
                <FlopramButton variant="danger">Danger</FlopramButton>
                <FlopramButton variant="success">Success</FlopramButton>
                <FlopramButton loading>Loading</FlopramButton>
              </div>
              <div className="flex flex-wrap gap-2 mt-2">
                <FlopramButton size="sm" variant="secondary">Small</FlopramButton>
                <FlopramButton size="lg" variant="secondary">Large</FlopramButton>
              </div>
            </Section>

            <Section index="10" title="Icon buttons" hint="Extended with accent + violet glow variants.">
              <div className="flex flex-wrap gap-2">
                <IconButton label="Search" variant="ghost" size="md"><Search className="w-4 h-4" /></IconButton>
                <IconButton label="New" variant="solid" size="md"><Plus className="w-4 h-4" /></IconButton>
                <IconButton label="AI" variant="accent" size="md"><Sparkles className="w-4 h-4" /></IconButton>
                <IconButton label="Mood" variant="violet" size="md"><Smile className="w-4 h-4" /></IconButton>
                <IconButton label="Send" variant="outline" size="md"><Send className="w-4 h-4" /></IconButton>
              </div>
            </Section>

            <Section index="11" title="Search field" hint="Glass pill, 44px target, clear action.">
              <SearchField value={query} onChange={setQuery} placeholder="Search chats, messages, people…" />
            </Section>

            <Section index="12" title="Filter chips" hint="Single-select pills with optional dot.">
              <div className="flex flex-wrap gap-2">
                {["all", "unread", "groups", "media"].map((id) => (
                  <FilterChip key={id} selected={chip === id} dot={id === "unread"} onClick={() => setChip(id)}>
                    {id.charAt(0).toUpperCase() + id.slice(1)}
                  </FilterChip>
                ))}
              </div>
            </Section>

            <Section index="13" title="Avatars" hint="4pt size scale, gradient fallback, ring + presence dot.">
              <div className="flex items-end gap-3">
                <FlopramAvatar username="Ada" size="xs" />
                <FlopramAvatar username="Ada" size="sm" online />
                <FlopramAvatar username="Ada" size="md" online ring />
                <FlopramAvatar username="Ada" size="lg" />
                <FlopramAvatar username="Ada" size="xl" online={false} />
              </div>
            </Section>

            <Section index="14" title="Dividers" hint="Hairlines, vertical bars, labeled rules.">
              <div className="space-y-3">
                <Divider />
                <Divider label="Today" />
                <div className="flex items-center gap-3 h-6">
                  <span className="text-caption text-white/50">Inline</span>
                  <Divider direction="vertical" />
                  <span className="text-caption text-white/50">items</span>
                </div>
              </div>
            </Section>

            <Section index="15" title="Toasts" hint="Canonical provider (top-right stack, chat deep-link). Fire one:">
              <FlopramButton
                variant="secondary"
                onClick={() => addToast("Flopram", "This is a toast from the visual engine.", undefined, undefined)}
              >
                <Check className="w-4 h-4" /> Show toast
              </FlopramButton>
            </Section>

            <Section index="16" title="Modals" hint="Centered glass dialog, ESC + backdrop dismiss.">
              <FlopramButton variant="secondary" onClick={() => setModalOpen(true)}>
                Open modal
              </FlopramButton>
              {modalOpen && (
                <Modal title="Example modal" subtitle="Built on the Modal primitive" onClose={() => setModalOpen(false)}>
                  <p className="text-body text-white/70">
                    Every dialog in the app shares this surface, spacing, and dismiss behavior.
                  </p>
                  <div className="mt-4 flex justify-end">
                    <FlopramButton onClick={() => setModalOpen(false)}>Done</FlopramButton>
                  </div>
                </Modal>
              )}
            </Section>

            <Section index="17" title="Bottom sheets" hint="Grab handle, slide-up, scrollable body.">
              <FlopramButton variant="secondary" onClick={() => setSheetOpen(true)}>
                Open sheet
              </FlopramButton>
              {sheetOpen && (
                <BottomSheet title="Example sheet" onClose={() => setSheetOpen(false)}>
                  {["First action", "Second action", "Destructive action"].map((a) => (
                    <button
                      key={a}
                      onClick={() => setSheetOpen(false)}
                      className="w-full px-4 py-3 text-left text-[15px] text-white rounded-xl active:bg-white/10 flex items-center gap-3"
                    >
                      <span className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/10" />
                      {a}
                    </button>
                  ))}
                </BottomSheet>
              )}
            </Section>

            <Section index="18" title="Skeleton loaders" hint="Pulse base + shimmer sweep + chat-shaped composites.">
              <div className="space-y-2">
                <div className="flex items-center gap-3">
                  <SkeletonAvatar size={44} />
                  <div className="flex-1 space-y-2">
                    <SkeletonText className="w-32" />
                    <SkeletonText className="w-48 opacity-60" />
                  </div>
                </div>
                <Skeleton className="h-16 rounded-2xl" shimmer />
              </div>
            </Section>

            <Section index="19" title="Floating navigation dock" hint="Glass pill nav for phone shells. Four permanent destinations from components/nav.ts — Home / Chats / Spaces / You. Try it:">
              <div className="flex justify-center py-2">
                <FloatingDock items={DOCK_ITEMS} activeId={dockTab} onSelect={setDockTab} />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2" aria-label="Contextual actions example">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] border border-white/10 px-3 py-1.5 text-caption text-white/60">
                  <Sparkles className="w-3.5 h-3.5" /> Assistant · contextual
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] border border-white/10 px-3 py-1.5 text-caption text-white/60">
                  <Phone className="w-3.5 h-3.5" /> Calls · contextual
                </span>
              </div>
              <p className="mt-2 text-center text-body-sm text-white/40">
                AI and Calls open from Home, Explore, or conversation chrome — never as dock tabs.
              </p>
            </Section>

            <Section index="20" title="Page transitions" hint="One motion language, keyed remounts, reduced-motion safe.">
              <div className="flex gap-2 mb-3">
                <FilterChip selected={transitionTab === "one"} onClick={() => setTransitionTab("one")}>Panel one</FilterChip>
                <FilterChip selected={transitionTab === "two"} onClick={() => setTransitionTab("two")}>Panel two</FilterChip>
              </div>
              <PageTransition transitionKey={transitionTab}>
                <div className="rounded-2xl glass p-5 text-center">
                  <p className="text-h4 text-white">{transitionTab === "one" ? "First panel" : "Second panel"}</p>
                  <p className="text-body-sm text-white/40 mt-1">Switch tabs to replay the rise transition.</p>
                </div>
              </PageTransition>
            </Section>

            <footer className="text-center text-micro text-white/25 font-mono pb-4">
              flopram visual engine · phase 1 · 20/20 primitives
            </footer>
          </div>
        </main>
      </div>
    </FlopramBackground>
  );
}
