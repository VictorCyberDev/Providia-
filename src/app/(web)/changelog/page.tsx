import type { Metadata } from "next";
import { Badge } from "@/components/ui/Badge";
import { DemoNote, SimplePage } from "@/components/web/SimplePage";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "What’s new", description: "What changed in Providia, in one sentence each." };

// Version chip + date + one sentence of user benefit (note n29).
const ENTRIES = [
  { v: "0.3", date: "2026-09-24", text: "Choose exactly which cookies run on your device, and change your mind anytime from any footer." },
  { v: "0.2", date: "2026-09-17", text: "See why a scholarship matches you: every score now lists its reasons and what’s missing." },
  { v: "0.1", date: "2026-09-01", text: "Providia’s first demo: find, check and save sample scholarships." },
];

export default function Changelog() {
  return (
    <SimplePage eyebrow="Product" title="What’s new">
      <DemoNote>Sample entries for the demo build.</DemoNote>
      <ol className="flex flex-col gap-3">
        {ENTRIES.map((e) => (
          <li key={e.v} className="flex flex-col gap-2 rounded-lg bg-surface p-5 shadow-1 sm:flex-row sm:items-center sm:gap-4">
            <span className="flex items-center gap-3">
              <Badge tone="accent">v{e.v}</Badge>
              <span className="w-[100px] text-[14px] text-ink-3">{formatDate(e.date).replace("Sept", "Sep")}</span>
            </span>
            <span className="text-[15px] leading-[22px]">{e.text}</span>
          </li>
        ))}
      </ol>
    </SimplePage>
  );
}
