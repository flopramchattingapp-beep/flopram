const ONBOARDING_KEY = "flopram_onboarding_v3";
const GUIDES_KEY = "flopram_guides_seen_v3";
const APP_VERSION = "3.4.1";

export type OnboardingState = {
  completed: boolean;
  version: string;
  steps: { avatar: boolean; notifications: boolean; business: boolean };
};

export function getOnboarding(): OnboardingState | null {
  try {
    const raw = localStorage.getItem(ONBOARDING_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

export function setOnboarding(state: OnboardingState) {
  localStorage.setItem(ONBOARDING_KEY, JSON.stringify(state));
}

export function isOnboardingComplete(): boolean {
  const s = getOnboarding();
  return !!s?.completed && s.version === APP_VERSION;
}

export function markOnboardingComplete(steps: OnboardingState["steps"]) {
  setOnboarding({ completed: true, version: APP_VERSION, steps });
}

export function shouldShowGuide(featureId: string): boolean {
  try {
    const raw = localStorage.getItem(GUIDES_KEY);
    const seen: Record<string, string> = raw ? JSON.parse(raw) : {};
    // Show once per app version. If version mismatch, treat as unseen.
    return seen[featureId] !== APP_VERSION;
  } catch { return true; }
}

export function markGuideSeen(featureId: string) {
  try {
    const raw = localStorage.getItem(GUIDES_KEY);
    const seen: Record<string, string> = raw ? JSON.parse(raw) : {};
    seen[featureId] = APP_VERSION;
    localStorage.setItem(GUIDES_KEY, JSON.stringify(seen));
  } catch {}
}

export function resetGuidesForUpdate() {
  // Called when app version bumps — next visit will show guides again for updated features
  // We keep the key but bump version check will naturally re-show; this helper clears old.
  try { localStorage.removeItem(GUIDES_KEY); } catch {}
}

export const FEATURE_GUIDES: Record<string, { title: string; body: string }> = {
  ghost: { title: "Ghost Mode", body: "Chat anonymously with random aliases. Only you decide when to reveal your identity. Tap Ghost in the header to start a private room." },
  dark: { title: "Dark Chambers", body: "Onion-routed, E2EE chambers with 3 hops (Guard → Middle → Exit). No logs, no metadata — messages vanish on purge." },
  communities: { title: "Communities", body: "Organize chats into communities with announcement channels. Create, join, and manage members from one place." },
  channels: { title: "Channels", body: "Broadcast to thousands. Follow channels, react to posts, and never miss an update." },
  status: { title: "Status", body: "Share photos, videos, or text that disappear in 24h. Tap any avatar ring to view." },
  calls: { title: "Calls", body: "Voice and video calls with hide-IP relay. Group calls support multiple peers with mesh audio." },
  business: { title: "Business Profile", body: "Set up hours, catalog, and verification to appear as a trusted business." },
  ai: { title: "AI Assistant", body: "Ask, translate, or tone-shift messages. The assistant lives in the AI tab and inside any chat." },
  polls: { title: "Polls", body: "Create polls in groups to decide quickly. Vote and see live results." },
  payments: { title: "Payments", body: "Send tips in chat — amount, note, and instant receipt. Check balance in Settings." },
};

export const ONBOARDING_VERSION = APP_VERSION;
