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
  title: "Flopram",
  description: "Modern chat application",
  icons: {
    icon: "/logo.png",
    apple: "/logo.png",
  },
  openGraph: {
    title: "Flopram",
    description: "Modern chat application",
    type: "website",
    siteName: "Flopram",
  },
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
