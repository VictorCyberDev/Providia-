"use client";
import { useId } from "react";
import { Download, Info } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { UPDATED_LABEL, downloadCsv } from "./data";
import { DEMO_TODAY } from "@/data";

const FILTERS = [
  { label: "Date range", options: ["Last 30 days", "Last 7 days", "Last 90 days"] },
  { label: "Country", options: ["All countries", "Nigeria", "Ghana", "Kenya", "India", "South Africa"] },
  { label: "Plan", options: ["All plans", "Free", "Plus"] },
];

function Filter({ label, options }: { label: string; options: string[] }) {
  const id = useId();
  return (
    <div className="relative">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select
        id={id}
        defaultValue={options[0]}
        onChange={() => toast("Demo: filters don’t change the sample data.", { tone: "info" })}
        className="h-10 appearance-none rounded-sm border border-line bg-surface pl-3.5 pr-9 text-[14px] font-medium text-ink shadow-[0_1px_2px_rgb(13_19_16/0.05)] hover:bg-surface-2 focus:border-accent"
      >
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
      <svg aria-hidden viewBox="0 0 20 20" className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-ink-3">
        <path d="M5 7.5l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

/** Page header: title, the "Sample data" line, demo filters and a real CSV export. */
export function AdminHeader({ title, csvName, csv }: { title: string; csvName: string; csv: () => string }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="flex items-start gap-2 rounded-sm bg-info-soft px-3.5 py-2.5 text-[13px] leading-[18px] text-info">
        <Info aria-hidden className="mt-px size-4 shrink-0" strokeWidth={1.8} />
        <span>
          <b className="font-semibold">Demo admin</b> — in Phase 2 this requires staff sign-in with 2FA. Every number below is fictional sample data.
        </span>
      </p>
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-[28px] font-[740] leading-[33px] tracking-[-0.03em] lg:text-[30px] lg:leading-9">{title}</h1>
          <p className="text-[14px] text-ink-3">{UPDATED_LABEL}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filters (demo only)">
          {FILTERS.map((f) => (
            <Filter key={f.label} {...f} />
          ))}
          <Button
            variant="secondary"
            size="sm"
            icon={<Download strokeWidth={1.8} aria-hidden />}
            onClick={() => {
              downloadCsv(`providia-${csvName}-sample-${DEMO_TODAY}.csv`, csv());
              toast("CSV downloaded (sample data).");
            }}
          >
            Export CSV
          </Button>
        </div>
      </div>
    </div>
  );
}
