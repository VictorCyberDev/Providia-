import type { Metadata } from "next";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SystemPage } from "@/components/system/SystemPage";

export const metadata: Metadata = { title: "This page is private" };

/** 17.4 — 403. */
export default function ForbiddenPage() {
  return (
    <SystemPage
      icon={<Lock strokeWidth={1.8} />}
      title="This page is private"
      body="You might be logged in with a different account, or this link wasn’t shared with you."
      actions={
        <>
          <Button href="/login" block>
            Switch account
          </Button>
          <Button href="/" variant="text" block>
            Go home
          </Button>
        </>
      }
    />
  );
}
