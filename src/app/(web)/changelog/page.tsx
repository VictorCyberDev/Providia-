import type { Metadata } from "next";
import { Badge } from "@/components/ui/Badge";
import { SimplePage } from "@/components/web/SimplePage";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "What’s new", description: "What changed in Providia, in one sentence each." };

// Version chip + date + one sentence of user benefit (note n29).
const ENTRIES = [
  { v: "1.0", date: "2026-09-29", text: "Providia opens: real opportunities checked against official pages every day, official letterheads for 211 Nigerian universities and polytechnics, and free Plus when your friends join." },
];

export default function Changelog() {
  return (
    <SimplePage eyebrow="Product" title="What’s new">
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
