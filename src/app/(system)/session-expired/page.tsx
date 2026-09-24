import type { Metadata } from "next";
import { Timer } from "lucide-react";
import { SystemPage } from "@/components/system/SystemPage";
import { SessionExpiredForm } from "@/components/system/SessionExpiredForm";

export const metadata: Metadata = { title: "Signed out for safety" };

/** 17.5 — session expired, quick re-login. `?next=/app/...` returns the person to where they were. */
export default async function SessionExpiredPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <SystemPage icon={<Timer strokeWidth={1.8} />} title="You were signed out for safety" body="It’s been a while. Log back in and you’ll return right here, with your draft intact.">
      <SessionExpiredForm next={typeof next === "string" ? next : undefined} />
    </SystemPage>
  );
}
