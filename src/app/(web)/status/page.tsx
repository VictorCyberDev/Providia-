import type { Metadata } from "next";
import { CheckCircle2 } from "lucide-react";
import { DemoNote, SimplePage } from "@/components/web/SimplePage";

export const metadata: Metadata = { title: "Status", description: "Providia service status." };

const SERVICES = ["Website and app", "Sign-in and email codes", "Document Vault", "AI drafting", "Reminders and push"];

export default function Status() {
  return (
    <SimplePage eyebrow="Company" title="Status">
      <div role="status" className="flex items-center gap-3 rounded-lg bg-accent-soft px-5 py-4 text-accent-soft-ink">
        <CheckCircle2 aria-hidden strokeWidth={1.8} className="size-6 shrink-0" />
        <p className="text-[17px] font-[650]">All systems normal (demo)</p>
      </div>
      <DemoNote>This page is static in the demo build. Production will show live component status and incident history.</DemoNote>
      <ul className="overflow-hidden rounded-lg bg-surface shadow-1 [&>*+*]:hairline-t">
        {SERVICES.map((s) => (
          <li key={s} className="flex min-h-14 items-center justify-between gap-3 px-5 py-3 text-[15px]">
            {s}
            <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-accent-soft-ink">
              <CheckCircle2 aria-hidden className="size-4" /> Normal
            </span>
          </li>
        ))}
      </ul>
      <p className="text-[14px] text-ink-3">No incidents in the last 90 days (demo).</p>
    </SimplePage>
  );
}
