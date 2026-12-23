import { TouchCapture } from "@/components/web/TouchCapture";
import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ThemeScript } from "@/components/shell/ThemeScript";
import { PrefsSync } from "@/components/shell/PrefsSync";
import { SWRegister } from "@/components/shell/SWRegister";
import { SyncBoot } from "@/components/shell/SyncBoot";
import { Tracker } from "@/components/shell/Tracker";
import { Toaster } from "@/components/ui/Toast";
import { ConsentBanner } from "@/components/consent/ConsentBanner";
import { SITE_URL } from "@/lib/config";
import { DEMO_TODAY } from "@/data";

// Refresh the shared date injected into the client so deadline labels do not remain frozen at build time.
export const revalidate = 3600;

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const deploymentId = process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || "dev";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Providia: find the right opportunity, get ready for it, move forward", template: "%s · Providia" },
  description: "A global opportunity and career platform. Discover verified scholarships, fellowships, internships and jobs worldwide, see what fits you, prepare, learn what is missing and take the next step. Every listing shows when it was last checked against its official page.",
  openGraph: { siteName: "Providia", locale: "en_US", type: "website" },
  // Search Console / Bing Webmaster ownership tags, set from the environment once the owner has the codes.
  verification: {
    ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } : {}),
    ...(process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION ? { other: { "msvalidate.01": process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION } } : {}),
  },
  applicationName: "Providia",
  appleWebApp: { capable: true, title: "Providia", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "16x16 32x32 48x48" },
      { url: "/icons/favicon-48.png", sizes: "48x48", type: "image/png" },
      { url: "/icons/favicon-96.png", sizes: "96x96", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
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
        <script dangerouslySetInnerHTML={{ __html: `window.__PV_TODAY=${JSON.stringify(DEMO_TODAY)}` }} />
      </head>
      <body className="min-h-dvh">
        <a href="#main" className="sr-only z-[200] rounded-md bg-ink px-4 py-3 text-ink-inverse focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
          Skip to content
        </a>
        {children}
        <ConsentBanner />
        <Toaster />
        <PrefsSync />
        <SWRegister deploymentId={deploymentId} />
        <SyncBoot />
        <Tracker />
        <TouchCapture />
      </body>
    </html>
  );
}
