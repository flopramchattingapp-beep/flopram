/**
 * FLOPRAM attachment contract — the single shared configuration for the
 * desktop presenter (AttachmentMenu) and the mobile presenter
 * (mobile/AttachSheet).
 *
 * Both presenters show the same nine actions in the same order with the
 * same icons, labels and tints; only the surrounding UI differs (floating
 * glass card vs. bottom sheet). Keep presentation separate — this file
 * owns only the shared data, ordering and view-once resolution.
 */

import {
  Image as ImageIcon,
  Video,
  FileText,
  MapPin,
  Contact,
  BarChart3,
  CircleDollarSign,
  Eye,
  CalendarClock,
} from "lucide-react";

export type AttachmentKind =
  | "photo"
  | "video"
  | "file"
  | "location"
  | "contact"
  | "poll"
  | "payment"
  | "viewonce"
  | "schedule";

export interface AttachmentItemBase {
  kind: AttachmentKind;
  /** Base label; view-once resolves to "View-once on" when active. */
  label: string;
  hint: string;
  Icon: typeof FileText;
  tint: string;
}

export interface AttachmentItem extends AttachmentItemBase {
  active?: boolean;
}

export const VIEWONCE_BASE_LABEL = "View-once";
export const VIEWONCE_ACTIVE_LABEL = "View-once on";

/**
 * Canonical nine actions in canonical order. Icons, labels, hints and
 * tints match the pre-unification desktop + mobile implementations.
 */
export const ATTACHMENT_ITEMS: readonly AttachmentItemBase[] = [
  { kind: "photo", label: "Photo", hint: "Gallery", Icon: ImageIcon, tint: "from-emerald-500 to-teal-600" },
  { kind: "video", label: "Video", hint: "Clips", Icon: Video, tint: "from-violet-500 to-indigo-600" },
  { kind: "file", label: "File", hint: "Docs", Icon: FileText, tint: "from-[#2f7bff] to-[#1a4fb4]" },
  { kind: "location", label: "Location", hint: "Share", Icon: MapPin, tint: "from-sky-500 to-blue-600" },
  { kind: "contact", label: "Contact", hint: "Share", Icon: Contact, tint: "from-rose-500 to-pink-600" },
  { kind: "poll", label: "Poll", hint: "Vote", Icon: BarChart3, tint: "from-amber-500 to-orange-600" },
  { kind: "payment", label: "Payment", hint: "Send", Icon: CircleDollarSign, tint: "from-yellow-500 to-amber-600" },
  { kind: "viewonce", label: VIEWONCE_BASE_LABEL, hint: "Once", Icon: Eye, tint: "from-teal-500 to-emerald-600" },
  { kind: "schedule", label: "Schedule", hint: "Later", Icon: CalendarClock, tint: "from-slate-500 to-slate-700" },
];

/** Canonical kind order, derived from ATTACHMENT_ITEMS. */
export const ATTACHMENT_KINDS: readonly AttachmentKind[] = ATTACHMENT_ITEMS.map(
  (item) => item.kind
);

/** Only view-once has an active state, driven by the composer's toggle. */
export function isAttachmentActive(
  kind: AttachmentKind,
  viewOnceActive: boolean
): boolean {
  return kind === "viewonce" && viewOnceActive;
}

export function getAttachmentLabel(
  kind: AttachmentKind,
  viewOnceActive: boolean
): string {
  if (kind === "viewonce" && viewOnceActive) return VIEWONCE_ACTIVE_LABEL;
  return (
    ATTACHMENT_ITEMS.find((item) => item.kind === kind)?.label ?? kind
  );
}

/**
 * Shared resolver consumed by both presenters. Returns the nine actions
 * with the view-once label/active flag resolved for the given state.
 */
export function getAttachmentItems(
  viewOnceActive: boolean
): AttachmentItem[] {
  return ATTACHMENT_ITEMS.map((item) => {
    if (item.kind !== "viewonce") return { ...item };
    return {
      ...item,
      label: viewOnceActive ? VIEWONCE_ACTIVE_LABEL : VIEWONCE_BASE_LABEL,
      active: viewOnceActive,
    };
  });
}
