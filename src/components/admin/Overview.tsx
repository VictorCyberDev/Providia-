"use client";
import Link from "next/link";
import { OPPORTUNITIES } from "@/data/opportunities";
import { useState } from "react";
import { countryName } from "@/data";
import { useHydrated } from "@/lib/store";
import { useLetterheadRequests, useLetterheads } from "@/lib/letterheads";
import { Panel } from "./Panel";

const day = (iso: string) => Math.floor(new Date(`${iso}T00:00:00Z`).getTime() / 86_400_000);
const fmt = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Admin overview: live figures only (listings from the daily run, the letterhead library). */
export function Overview() {
  const hydrated = useHydrated();
  const library = useLetterheads({ admin: true });
  const requests = useLetterheadRequests();
  const [today] = useState(() => Math.floor(Date.now() / 86_400_000));
  const closing = OPPORTUNITIES.filter((o) => o.deadline && day(o.deadline) - today <= 7 && day(o.deadline) >= today);
  const byLevel = (["secondary", "undergraduate", "postgraduate"] as const).map((l) => ({ l, n: OPPORTUNITIES.filter((o) => o.levels.includes(l)).length }));

  const stats: Array<{ label: string; value: number | string; id?: string }> = [
    { label: "Live opportunities", value: OPPORTUNITIES.length, id: "live-count" },
    { label: "Added this week", value: OPPORTUNITIES.filter((o) => o.badges.includes("new")).length },
    { label: "Closing in 7 days", value: closing.length },
    { label: "Letterheads", value: library.length },
    { label: "Letterhead requests", value: hydrated ? requests.length : "–" },
  ];

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-[28px] font-[720] leading-[34px] tracking-[-0.03em] text-ink">Overview</h1>
        <p className="mt-1 text-[15px] text-ink-3">Listings are refreshed every morning by the daily run. Accounts live in Supabase.</p>
      </header>

      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg bg-surface p-4 shadow-1">
            <p className="text-[13px] text-ink-3">{s.label}</p>
            <p className="tabular mt-1 text-[26px] font-[720] tracking-[-0.02em] text-ink" data-testid={s.id}>
              {s.value}
            </p>
          </div>
        ))}
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Panel id="closing" title="Closing soon" meta="Deadlines in the next 7 days.">
          {closing.length === 0 ? (
            <p className="text-[14px] text-ink-3">Nothing closes in the next 7 days.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {closing.slice(0, 15).map((o) => (
                <li key={o.id} className="flex items-center gap-3 py-2.5">
                  <Link href={`/s/${o.slug}`} className="min-w-0 flex-1 truncate text-[15px] font-medium text-ink hover:underline">
                    {o.title}
                  </Link>
                  <span className="tabular shrink-0 text-[13px] text-ink-3">{fmt(o.deadline)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel id="levels" title="By level">
          <ul className="flex flex-col gap-2">
            {byLevel.map(({ l, n }) => (
              <li key={l} className="flex justify-between text-[15px]">
                <span className="capitalize text-ink-2">{l}</span>
                <span className="tabular font-semibold text-ink">{n}</span>
              </li>
            ))}
          </ul>
          <p className="text-[13px] text-ink-3">Host countries: {new Set(OPPORTUNITIES.map((o) => countryName(o.country))).size}</p>
        </Panel>
      </div>
    </div>
  );
}
