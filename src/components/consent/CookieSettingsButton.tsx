"use client";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { openCookieSettings } from "./openCookieSettings";

/** A link-styled button that opens the Preference Centre sheet. */
export function CookieSettingsButton({ className, children = "Cookie settings" }: { className?: string; children?: ReactNode }) {
  const router = useRouter();
  return (
    <button type="button" className={className} onClick={() => openCookieSettings(router.push)}>
      {children}
    </button>
  );
}
