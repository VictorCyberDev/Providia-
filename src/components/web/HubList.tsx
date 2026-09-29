"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { SearchX, WifiOff } from "lucide-react";
import { Chip } from "@/components/ui/Segmented";
import { StateView } from "@/components/ui/States";
import { Button } from "@/components/ui/Button";
import { OpportunityCard } from "@/components/opportunity/OpportunityCard";
import { daysLeft } from "@/components/opportunity/DeadlineChip";
import { getOpportunity, type Level, type Opportunity } from "@/data";
import { useHydrated, useStore, type State } from "@/lib/store";
import { useOnline } from "@/lib/useOnline";
import { AdSlot } from "./AdSlot";

const selUser = (s: State) => s.user;

/** A public listing card: match % only when signed in (it's meaningless without a profile). */
export function PublicCard({ o }: { o: Opportunity }) {
  const hydrated = useHydrated();
  const user = useStore(selUser);
  return <OpportunityCard o={o} href={`/s/${o.slug}`} showMatch={hydrated && Boolean(user)} className="w-full" />;
}

const LEVELS: Array<{ value: Level; label: string }> = [
  { value: "secondary", label: "Secondary" },
  { value: "undergraduate", label: "Undergraduate" },
  { value: "postgraduate", label: "Postgraduate" },
];

/**
 * Country hub list (SiteStructure "Country hub"): level chips, "Closing this week",
 * cards, then one reserved 90px ad placeholder. Warning listings never reach this
 * list (filtered on the server), so no ad can sit next to one.
 */
export function HubList({ ids, countryLabel }: { ids: string[]; countryLabel: string }) {
  const online = useOnline();
  const [level, setLevel] = useState<Level | null>(null);
  const all = useMemo(() => ids.map((id) => getOpportunity(id)).filter((o): o is Opportunity => Boolean(o)), [ids]);
  const list = useMemo(() => (level ? all.filter((o) => o.levels.includes(level)) : all), [all, level]);
  const soon = list.filter((o) => daysLeft(o.deadline) <= 7);
  const rest = list.filter((o) => daysLeft(o.deadline) > 7);

  return (
    <div className="flex flex-col gap-7">
      <div role="group" aria-label="Filter by level" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 no-scrollbar">
        {LEVELS.map((l) => (
          <Chip key={l.value} active={level === l.value} onClick={() => setLevel(level === l.value ? null : l.value)}>
            {l.label}
          </Chip>
        ))}
      </div>

      {!online && (
        <p role="status" className="flex items-center gap-2 rounded-md bg-surface-2 px-4 py-3 text-[14px] text-ink-2">
          <WifiOff aria-hidden className="size-4" /> You’re offline. These listings may be out of date until you reconnect.
        </p>
      )}

      {list.length === 0 ? (
        <StateView
          icon={<SearchX aria-hidden />}
          title={level ? `No ${level} listings in ${countryLabel} right now` : `No open listings in ${countryLabel} yet`}
          body="Nothing matches yet. New listings are added every day. Try another level, or browse every country."
          action={
            level ? (
              <Button variant="secondary" size="md" onClick={() => setLevel(null)}>
                Show all levels
              </Button>
            ) : (
              <Button variant="secondary" size="md" href="/scholarships">
                Browse all scholarships
              </Button>
            )
          }
        />
      ) : (
        <>
          {soon.length > 0 && (
            <section aria-labelledby="soon" className="flex flex-col gap-3.5">
              <h2 id="soon" className="text-[22px] font-bold tracking-[-0.02em]">
                Closing this week
              </h2>
              <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {soon.map((o) => (
                  <li key={o.id} className="flex">
                    <PublicCard o={o} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {rest.length > 0 && (
            <section aria-labelledby="more" className="flex flex-col gap-3.5">
              <h2 id="more" className="text-[22px] font-bold tracking-[-0.02em]">
                {soon.length ? "Later deadlines" : "Open now"}
              </h2>
              <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {rest.map((o) => (
                  <li key={o.id} className="flex">
                    <PublicCard o={o} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <AdSlot height={90} />

      <p className="text-[14px] leading-5 text-ink-3">
        We leave out listings that show scam signs.{" "}
        <Link href="/check" className="font-semibold text-accent-soft-ink underline underline-offset-[3px]">
          Check a scholarship
        </Link>{" "}
        if something looks off.
      </p>
    </div>
  );
}
