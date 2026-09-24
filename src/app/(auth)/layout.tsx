import type { Metadata } from "next";
import Link from "next/link";
import { Wordmark } from "@/components/ui/Logo";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * Minimal full-screen frame for sign-up, log-in, verification and the age steps.
 * Phone: edge-to-edge; each page pins its one primary action in the thumb zone.
 * Desktop: a centred 440px column under the wordmark. No ads, no app chrome.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-[calc(100dvh-1.75rem)] bg-bg md:flex md:flex-col md:items-center md:px-6 md:pb-16 md:pt-10">
      <Link href="/" aria-label="Providia home" className="mb-6 hidden rounded-md md:inline-flex">
        <Wordmark />
      </Link>
      <div className="mx-auto w-full md:max-w-[440px] md:rounded-xl md:bg-surface md:px-8 md:pb-8 md:pt-3 md:shadow-1">{children}</div>
    </div>
  );
}
