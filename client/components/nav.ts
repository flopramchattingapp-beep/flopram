/**
 * FLOPRAM information architecture — the single shared navigation model
 * for the mobile shell (FlopramShell + FloatingDock) and the desktop
 * rail (NavigationSidebar). Shared destinations are ordered consistently;
 * Calls and AI remain contextual views that shells expose as direct actions.
 */

export type Destination =
  | "home"
  | "chats"
  | "spaces"
  | "channels"
  | "updates"
  | "you";

/** Full-screen views opened contextually (dock hides, back returns). */
export type SecondaryView =
  | "channels"
  | "status"
  | "files"
  | "payments"
  | "settings"
  | "calls"
  | "assistant";

export const DESTINATIONS: { id: Destination; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "chats", label: "Chats" },
  { id: "updates", label: "Updates" },
  { id: "channels", label: "Channels" },
  // The "spaces" key opens CommunitiesPanel directly (Channels and Updates
  // are their own destinations in DESTINATIONS above; the protected
  // SpacesView segmented container is no longer routed to).
  { id: "spaces", label: "Communities" },
  { id: "you", label: "You" },
];

export const DESTINATION_TITLES: Record<Destination, string> = {
  home: "Home",
  chats: "Chats",
  spaces: "Communities",
  channels: "Channels",
  updates: "Updates",
  you: "You",
};

export const SECONDARY_TITLES: Record<SecondaryView, string> = {
  channels: "Channels",
  status: "Updates",
  files: "Files",
  payments: "Payments",
  settings: "Settings",
  calls: "Calls",
  assistant: "Assistant",
};
