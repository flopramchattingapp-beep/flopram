import type { Metadata } from "next";

const title = "Flopram Features — Private Chats, Communities & Calls";
const description = "Explore Flopram features including private one-to-one and group chats, 24-hour status updates, voice and video calls, communities, channels and privacy-focused rooms.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/features" },
  openGraph: {
    title,
    description,
    type: "website",
    siteName: "Flopram",
    url: "https://flopram.vercel.app/features",
  },
  twitter: { card: "summary", title, description },
};

export default function FeaturesLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
