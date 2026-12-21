"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { SearchX, WifiOff } from "lucide-react";
import { Chip } from "@/components/ui/Segmented";
import { StateView } from "@/components/ui/States";
import { Button } from "@/components/ui/Button";
import { daysLeft } from "@/components/opportunity/DeadlineChip";
import { PublicCard } from "@/components/web/HubList";
import type { Level, Opportunity } from "@/data";
import { useOnline } from "@/lib/useOnline";
import { AdSlot } from "./AdSlot";

const LEVELS: Array<{ value: Level; label: string }> = [
  { value: "secondary", label: "Secondary" },
  { value: "undergraduate", label: "Undergraduate" },
  { value: "postgraduate", label: "Postgraduate" },
];

export type RuntimeHubLabels = {
  filterLabel?: string;
  levels?: Partial<Record<Level, string>>;
  soonTitle?: string;
  laterTitle?: string;
  openTitle?: string;
  emptyTitle?: string;
  emptyLevelTitle?: string;
  emptyBody?: string;
  showAll?: string;
  browseAll?: string;
  offline?: string;
  trustText?: string;
  checkLabel?: string;
};

/** Runtime-backed public hub list. Database-only records render without static client lookups. */
export function RuntimeHubList({ opportunities, countryLabel, labels, locale }: { opportunities: Opportunity[]; countryLabel: string; labels?: RuntimeHubLabels; locale?: "fr" | "es" | "pt" }) {
  const online = useOnline();
  const [level, setLevel] = useState<Level | null>(null);
  const list = useMemo(() => (level ? opportunities.filter((o) => o.levels.includes(level)) : opportunities), [opportunities, level]);
  const soon = list.filter((o) => Boolean(o.deadline) && daysLeft(o.deadline) <= 7);
  const rest = list.filter((o) => !o.deadline || daysLeft(o.deadline) > 7);
  const selectedLevel = level ? labels?.levels?.[level] ?? level : "";

  return (
    <div className="flex flex-col gap-7">
      <div role="group" aria-label={labels?.filterLabel ?? "Filter by level"} className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 no-scrollbar">
        {LEVELS.map((l) => (
          <Chip key={l.value} active={level === l.value} onClick={() => setLevel(level === l.value ? null : l.value)}>
            {labels?.levels?.[l.value] ?? l.label}
          </Chip>
        ))}
      </div>

      {!online && (
        <p role="status" className="flex items-center gap-2 rounded-md bg-surface-2 px-4 py-3 text-[14px] text-ink-2">
          <WifiOff aria-hidden className="size-4" /> {labels?.offline ?? "You’re offline. These listings may be out of date until you reconnect."}
        </p>
      )}

      {list.length === 0 ? (
        <StateView
          icon={<SearchX aria-hidden />}
          title={level
            ? (labels?.emptyLevelTitle?.replace("{level}", selectedLevel).replace("{country}", countryLabel) ?? `No ${selectedLevel} listings in ${countryLabel} right now`)
            : (labels?.emptyTitle ?? `No open listings in ${countryLabel} yet`)}
          body={labels?.emptyBody ?? "Nothing matches yet. New listings are added as we find and confirm them. Try another level, or browse every country."}
          action={
            level ? (
              <Button variant="secondary" size="md" onClick={() => setLevel(null)}>{labels?.showAll ?? "Show all levels"}</Button>
            ) : (
              <Button variant="secondary" size="md" href="/scholarships">{labels?.browseAll ?? "Browse all scholarships"}</Button>
            )
          }
        />
      ) : (
        <>
          {soon.length > 0 && (
            <section aria-labelledby="soon" className="flex flex-col gap-3.5">
              <h2 id="soon" className="text-[22px] font-bold tracking-[-0.02em]">{labels?.soonTitle ?? "Closing this week"}</h2>
              <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {soon.map((o) => <li key={o.id} className="flex"><PublicCard o={o} locale={locale} /></li>)}
              </ul>
            </section>
          )}
          {rest.length > 0 && (
            <section aria-labelledby="more" className="flex flex-col gap-3.5">
              <h2 id="more" className="text-[22px] font-bold tracking-[-0.02em]">{soon.length ? (labels?.laterTitle ?? "Later deadlines") : (labels?.openTitle ?? "Open now")}</h2>
              <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {rest.map((o) => <li key={o.id} className="flex"><PublicCard o={o} /></li>)}
              </ul>
            </section>
          )}
        </>
      )}

      <AdSlot height={90} />
      <p className="text-[14px] leading-5 text-ink-3">
        {labels?.trustText ?? "We leave out listings that show scam signs."}{" "}
        <Link href="/check" className="font-semibold text-accent-soft-ink underline underline-offset-[3px]">{labels?.checkLabel ?? "Check a scholarship"}</Link>
      </p>
    </div>
  );
}
