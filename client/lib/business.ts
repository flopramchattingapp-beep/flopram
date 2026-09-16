import type { BusinessPublic } from "./types";

/**
 * Display name override for business conversations (Stage 8).
 * Returns the trusted business name for 1:1 business chats, else null
 * so callers fall back to their existing naming. Groups never qualify.
 */
export function businessNameOf(chat: {
  isGroup: boolean;
  business?: BusinessPublic | null;
}): string | null {
  if (chat.isGroup) return null;
  const name = chat.business?.businessName?.trim();
  return name ? name : null;
}

export interface BusinessInquiry {
  id: string;
  label: string;
  /** Editable draft inserted into the composer — the user always sends. */
  draft: string;
}

/**
 * Generic inquiry starters for business conversations. Fixed set of
 * universally askable questions; tapping one fills the composer as an
 * editable draft sent through the normal message flow — no fake actions,
 * no new message type, no backend.
 */
export const BUSINESS_INQUIRIES: BusinessInquiry[] = [
  { id: "hours", label: "Hours", draft: "What are your opening hours?" },
  { id: "pricing", label: "Pricing", draft: "Could you share your pricing?" },
  { id: "location", label: "Location", draft: "Where are you located?" },
  { id: "services", label: "Services", draft: "What services do you offer?" },
];

/** Insert a draft: empty composer takes it, otherwise append (no dupes). */
export function applyInquiryDraft(current: string, draft: string): string {
  const base = current.trim();
  if (!base) return draft;
  if (base.includes(draft)) return current;
  return `${current.replace(/\s+$/, "")}\n${draft}`;
}
