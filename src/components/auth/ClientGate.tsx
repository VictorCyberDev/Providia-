"use client";
import type { ReactNode } from "react";
import { useHydrated } from "@/lib/store";

/**
 * Auth and onboarding screens read this browser's storage (draft, account, limits),
 * so they render after hydration. The placeholder keeps the frame steady (no layout shift).
 */
export function ClientGate({ children }: { children: ReactNode }) {
  const hydrated = useHydrated();
  if (!hydrated)
    return (
      <div aria-busy="true" aria-label="Loading" className="flex min-h-[calc(100dvh-1.75rem)] flex-col gap-5 px-5 pt-16 md:min-h-[420px] md:px-0">
        <div className="skeleton h-9 w-3/4 rounded-md" />
        <div className="skeleton h-5 w-full rounded-md" />
        <div className="skeleton mt-4 h-[54px] w-full rounded-md" />
        <div className="skeleton h-[54px] w-full rounded-md" />
      </div>
    );
  return <>{children}</>;
}
