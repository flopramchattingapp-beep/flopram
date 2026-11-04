/**
 * Landing "look inside" book (P3 redesign).
 *
 * Each entry is one spread of the landing-page flip-book. Images live in
 * client/public/landing and are pre-cropped 90-quality JPEGs (~110 KB each).
 *
 * The two screenshots that carried account data were re-cropped before being
 * committed; raw captures stay in client/landing-source (git-ignored).
 */

export interface BookPage {
  /** Path under /public. */
  src: string;
  /** Screen-reader description of what the screenshot shows. */
  alt: string;
  /** Small uppercase kicker, e.g. "Privacy". */
  tag: string;
  /** Spread headline. */
  title: string;
  /** One-sentence description. Keep this factual — no guarantees. */
  caption: string;
}

export const BOOK_PAGES: BookPage[] = [
  {
    src: "/landing/01-ghost-mode.jpg",
    alt: "Ghost Mode screen listing temporary aliases, private rooms, ephemeral messages and reduced identity exposure.",
    tag: "Privacy",
    title: "Ghost Mode",
    caption:
      "Temporary aliases, invite-only rooms and messages that fade. Your name and photo stay out of the room.",
  },
  {
    src: "/landing/02-dark-chambers.jpg",
    alt: "Dark Chambers screen with Personal, Secure and Temporary room options and their lifetimes.",
    tag: "Chambers",
    title: "Dark Chambers",
    caption:
      "Three room types with real lifetimes — 24 hours, one hour, fifteen minutes. Pick the one that fits.",
  },
  {
    src: "/landing/03-sealed-room.jpg",
    alt: "An empty sealed chamber showing its trusted-sealed badge, expiry countdown and composer.",
    tag: "Inside a chamber",
    title: "Sealed silence",
    caption:
      "A chamber before its first message. Messages and the room itself expire when the timer runs out.",
  },
  {
    src: "/landing/04-live-chat.jpg",
    alt: "A chat conversation showing the reconnect banner, sent messages and the attachment composer.",
    tag: "Chat",
    title: "The everyday view",
    caption:
      "A real conversation during a dropped connection: the banner tells the truth instead of pretending it sent.",
  },
  {
    src: "/landing/05-link-device.jpg",
    alt: "Link a companion device screen with a QR code, an eight-character pairing code and an expiry timer.",
    tag: "Devices",
    title: "Link a device",
    caption:
      "Approve a companion device from one you already trust. The new device never sees your password.",
  },
  {
    src: "/landing/06-create-account.jpg",
    alt: "Create account form with username, email, an optional phone field and a password field.",
    tag: "Onboarding",
    title: "Start without a phone number",
    caption:
      "Username, email, and an optional phone. That's the whole form — no number required to sign up.",
  },
];

/** Auto-advance interval for the flip-book, in milliseconds. */
export const BOOK_AUTO_MS = 5200;

/** Flip animation duration, in milliseconds. */
export const BOOK_FLIP_MS = 720;
