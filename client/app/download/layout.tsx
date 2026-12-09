import type { Metadata } from "next";

const title = "Download Flopram — Official App & Platform Options";
const description = "Find Flopram's platform options, check current release availability and system requirements, or open the Flopram web app.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/download" },
  openGraph: {
    title,
    description,
    type: "website",
    siteName: "Flopram",
    url: "https://flopram.vercel.app/download",
  },
  twitter: { card: "summary", title, description },
};

export default function DownloadLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
