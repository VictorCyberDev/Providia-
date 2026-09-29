import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ThemeScript } from "@/components/shell/ThemeScript";
import { PrefsSync } from "@/components/shell/PrefsSync";
import { SWRegister } from "@/components/shell/SWRegister";
import { Toaster } from "@/components/ui/Toast";
import { ConsentBanner } from "@/components/consent/ConsentBanner";
import { SITE_URL } from "@/lib/config";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Providia — find scholarships you can actually win", template: "%s · Providia" },
  description: "Providia helps students find, check and apply for scholarships, fellowships and grants, with every listing checked against its official page.",
  applicationName: "Providia",
  robots: { index: true, follow: true },
  appleWebApp: { capable: true, title: "Providia", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/icons/favicon-32.png", sizes: "32x32" }],
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f6f4" },
    { media: "(prefers-color-scheme: dark)", color: "#090d0b" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="min-h-dvh">
        <a href="#main" className="sr-only z-[200] rounded-md bg-ink px-4 py-3 text-ink-inverse focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
          Skip to content
        </a>
        {children}
        <ConsentBanner />
        <Toaster />
        <PrefsSync />
        <SWRegister />
      </body>
    </html>
  );
}
