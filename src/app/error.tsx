"use client";
import { useEffect } from "react";
import { ServerCrash } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SystemPage } from "@/components/system/SystemPage";

/** 17.3 — 500. Calm and specific: "It's not you. Your work is saved." (note n8). */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // Phase 2: report to error monitoring. Demo: console only, no personal data.
    console.error("[providia] route error", error.digest ?? error.message);
  }, [error]);

  return (
    <SystemPage
      tone="warn"
      icon={<ServerCrash strokeWidth={1.8} />}
      title="Something went wrong on our side"
      body="It’s not you. Your work is saved. We’ve been alerted and are on it."
      actions={
        <>
          <Button block onClick={() => reset()}>
            Try again
          </Button>
          <Button href="/status" variant="text" block>
            Check status
          </Button>
        </>
      }
      footnote={error.digest ? <>Reference: <span className="tabular">{error.digest}</span></> : undefined}
    />
  );
}
