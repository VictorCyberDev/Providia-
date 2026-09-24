"use client";
import { useState } from "react";
import { FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SystemPage } from "@/components/system/SystemPage";

/** Demo-only: throws during render on request so src/app/error.tsx (17.3) can be shown. */
export function DemoCrash() {
  const [crash, setCrash] = useState(false);
  if (crash) throw new Error("Demo: simulated server error (from /demo-500)");
  return (
    <SystemPage
      icon={<FlaskConical strokeWidth={1.8} />}
      title="Preview the error page"
      body="This demo page breaks on purpose so you can see what people see when something fails on our side. Nothing is lost."
      actions={
        <>
          <Button block onClick={() => setCrash(true)}>
            Simulate a server error
          </Button>
          <Button href="/admin/ops#demo" variant="text" block>
            Back to demo controls
          </Button>
        </>
      }
    />
  );
}
