import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import Providers from "@/components/Providers";
import { ThemeProvider } from "@/components/ThemeContext";
import { ToastProvider } from "@/components/ToastProvider";
import { DeviceProvider } from "@/context/DeviceContext";
import AppLockGate from "@/components/AppLockGate";
import OfflineBanner from "@/components/OfflineBanner";
import WebsiteExperience from "@/components/landing/WebsiteExperience";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://flopram.vercel.app"),
  title: {
    default: "Flopram — Private Messaging, Communities & Calls",
    template: "%s | Flopram",
  },
  applicationName: "Flopram",
  alternates: { canonical: "/" },
  description:
    "Flopram is an African-founded messaging app for private one-to-one and group chats, communities, voice and video calls, and 24-hour status updates. Connect on web, Android and desktop.",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  icons: {
    icon: "/logo.png",
    apple: "/logo.png",
  },
  openGraph: {
    title: "Flopram — Private Messaging, Communities & Calls",
    description:
      "Private one-to-one and group chats, communities, voice and video calls, and 24-hour status updates on Flopram.",
    type: "website",
    siteName: "Flopram",
    url: "https://flopram.vercel.app/",
  },
  twitter: {
    card: "summary",
    title: "Flopram — Private Messaging, Communities & Calls",
    description:
      "Private one-to-one and group chats, communities, voice and video calls, and 24-hour status updates on Flopram.",
  },
};

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "name": "Flopram",
      "url": "https://flopram.vercel.app/",
      "logo": "https://flopram.vercel.app/logo.png",
      "description": "Flopram is an independently developed communication and social platform for messaging, voice and video calls, statuses, communities and discovery.",
      "sameAs": [\n        "https://www.instagram.com/officialflopram/",\n        "https://www.tiktok.com/@flopram",\n        "https://x.com/officialflopram",\n        "https://youtube.com/@officialflopram"\n      ],
    },
    {
      "@type": "SoftwareApplication",
      "name": "Flopram",
      "applicationCategory": "CommunicationApplication",
      "operatingSystem": "Web, Android",
      "url": "https://flopram.vercel.app/",
      "description": "A communication and social platform for messaging, voice and video calls, statuses and communities.",
    },
    {\n      "@type": "WebSite",
      "name": "Flopram",
      "url": "https://flopram.vercel.app/",
      "description": "Flopram is an African-founded messaging app for private chats, communities, calls and status updates.",
      "inLanguage": "en",
    },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={jakarta.variable}>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
        <link rel="manifest" href="/manifest.json" />
        <link rel="icon" href="/logo.png" />
        <link rel="apple-touch-icon" href="/logo.png" />
        <meta name="theme-color" content="#02050b" />
      </head>
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }}
        />
        <ThemeProvider>
          <DeviceProvider>
            <Providers>
              <ToastProvider>
                <AppLockGate>
                  <OfflineBanner />
                  <div id="app-root" className="fixed inset-0 w-full h-full overflow-hidden">
                    <WebsiteExperience>{children}</WebsiteExperience>
                  </div>
                </AppLockGate>
              </ToastProvider>
            </Providers>
          </DeviceProvider>
        </ThemeProvider>
        <script dangerouslySetInnerHTML={{ __html: `
          if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', function() {
              var root = document.getElementById('app-root');
              if (root) {
                var vh = window.visualViewport.height + 'px';
                root.style.height = vh;
                root.style.maxHeight = vh;
              }
            });
          }
        `}} />
      </body>
    </html>
  );
}
