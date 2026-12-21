import Link from "next/link";
"use client";
import "./globals.css";
import { useEffect } from "react";
import { reportError } from "@/lib/reportError";

/**
 * 17.3 — last-resort 500 when the root layout itself fails. It replaces the
 * root layout, so it renders its own <html>/<body> and avoids any component
 * that could depend on the failing tree (plain elements + tokens only).
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportError(error);
  }, [error]);

  return (
    <html lang="en">
      <head>
        <title>Something went wrong · Providia</title>
        <meta name="robots" content="noindex, nofollow" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      </head>
      <body className="min-h-dvh bg-bg font-sans text-ink">
        <main id="main" className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col gap-4 px-6 pb-[34px] pt-6 md:justify-center">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- full reload on purpose: the app tree failed */}
          <a href="/" className="inline-flex h-11 items-center gap-1.5 self-start" aria-label="Providia home">
            <svg viewBox="0 0 48 48" aria-hidden className="size-[22px] text-accent">
              <path d="M14 42V10h12.5a9.5 9.5 0 0 1 0 19H14" fill="none" stroke="currentColor" strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M37 3.5l1.7 4.6 4.6 1.7-4.6 1.7L37 16.1l-1.7-4.6-4.6-1.7 4.6-1.7z" fill="currentColor" />
            </svg>
            <span className="text-[17px] font-[720] leading-none tracking-[-0.045em]">providia</span>
          </a>
          <div className="flex-1 md:hidden" aria-hidden />
          <span className="flex size-16 items-center justify-center rounded-[20px] bg-warning-soft text-warning" aria-hidden>
            <svg viewBox="0 0 24 24" className="size-[30px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="18" height="8" rx="1" />
              <rect x="3" y="13" width="18" height="8" rx="1" />
              <path d="M7 7h.01M7 17h.01" />
            </svg>
          </span>
          <div className="flex flex-col gap-2.5">
            <h1 className="text-[28px] font-[720] leading-[33px] tracking-[-0.03em]">Something went wrong on our side</h1>
            <p className="text-base leading-[23px] text-ink-3">It’s not you. Your work is saved. We’ve been alerted and are on it.</p>
          </div>
          <div className="flex-1 md:hidden" aria-hidden />
          <div className="mt-4 flex flex-col gap-1">
            <button
              type="button"
              onClick={() => reset()}
              className="h-[54px] w-full rounded-md bg-accent text-[17px] font-semibold text-accent-ink shadow-accent active:scale-[0.97]"
            >
              Try again
            </button>
            <Link href="/status" className="flex h-[54px] w-full items-center justify-center rounded-md text-[17px] font-semibold text-accent-soft-ink hover:bg-accent-soft">
              Check status
            </Link>
          </div>
        </main>
      </body>
    </html>
  );
}
