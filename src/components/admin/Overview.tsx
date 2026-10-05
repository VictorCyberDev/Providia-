"use client";
import Link from "next/link";
import { OPPORTUNITIES } from "@/data/opportunities";
import { useState } from "react";
import { countryName } from "@/data";
import { useHydrated } from "@/lib/store";
import { useLetterheadRequests, useLetterheads } from "@/lib/letterheads";
import { Panel } from "./Panel";
import { ago, useAdmin, type AdminSummary } from "@/lib/adminApi";

const KIND: Record<string, string> = { support: "Support", "privacy-complaint": "Privacy complaint", "scam-report": "Scam report", "listing-report": "Listing report" };

function Stat({ label, value, sub, id }: { label: string; value: number | string; sub?: string; id?: string }) {
  return (
    <div className="rounded-lg bg-surface p-4 shadow-1">
      <p className="text-[13px] text-ink-3">{label}</p>
      <p className="tabular mt-1 text-[26px] font-[720] tracking-[-0.02em] text-ink" data-testid={id}>
        {value}
      </p>
      {sub && <p className="mt-0.5 text-[12px] leading-4 text-ink-3">{sub}</p>}
    </div>
  );
}

const day = (iso: string) => Math.floor(new Date(`${iso}T00:00:00Z`).getTime() / 86_400_000);
const fmt = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Admin overview: live figures only (listings from the daily run, the letterhead library). */
export function Overview() {
  const hydrated = useHydrated();
  const library = useLetterheads({ admin: true });
  const requests = useLetterheadRequests();
  const { data: live, state } = useAdmin<AdminSummary>("/api/admin/summary");
  const n = (v: number | undefined) => (live ? (v ?? 0) : "–");
  const [today] = useState(() => Math.floor(Date.now() / 86_400_000));
  const closing = OPPORTUNITIES.filter((o) => o.deadline && day(o.deadline) - today <= 7 && day(o.deadline) >= today);
  const byLevel = (["secondary", "undergraduate", "postgraduate"] as const).map((l) => ({ l, n: OPPORTUNITIES.filter((o) => o.levels.includes(l)).length }));

  const stats: Array<{ label: string; value: number | string; id?: string }> = [
    { label: "Live opportunities", value: OPPORTUNITIES.length, id: "live-count" },
    { label: "Waiting to check", value: n(live?.collector.queued) },
    { label: "Added this week", value: OPPORTUNITIES.filter((o) => o.badges.includes("new")).length },
    { label: "Closing in 7 days", value: closing.length },
    { label: "Letterheads", value: library.length },
    { label: "Letterhead requests", value: hydrated ? requests.length : "–" },
  ];

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-[28px] font-[720] leading-[34px] tracking-[-0.03em] text-ink">Overview</h1>
        <p className="mt-1 text-[15px] text-ink-3">Live figures from your database. Listings are refreshed by the collector and published by the daily run.</p>
      </header>

      {state === "offline" && <p className="rounded-md bg-surface-2 px-4 py-3 text-[14px] text-ink-3">People and usage figures appear when the site is connected to Supabase.</p>}
      {state === "error" && <p className="rounded-md bg-warning-soft px-4 py-3 text-[14px] text-warning">Couldn’t load the live figures. Refresh to try again.</p>}

      <section aria-label="People" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Stat label="Accounts" value={n(live?.people.total)} sub={live ? `+${live.people.new7} this week` : undefined} id="people-total" />
        <Stat label="Active this week" value={n(live?.people.active7)} sub="Signed in in the last 7 days" />
        <Stat label="Plus members" value={n(live?.people.plus)} />
        <Stat label="AI requests today" value={n(live?.usage.aiToday)} />
        <Stat label="Messages this week" value={n(live?.inbox.last7)} sub={live ? `${live.errors.last24} errors in 24 h` : undefined} />
      </section>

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
        <Panel id="inbox" title="Messages" meta="Support, privacy complaints and reports. Each one is also emailed to you.">
          {!live?.inbox.recent.length ? (
            <p className="text-[14px] text-ink-3">{live ? "No messages yet." : "–"}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {live.inbox.recent.map((m) => (
                <li key={m.id} className="flex flex-col gap-1 py-3">
                  <p className="flex flex-wrap items-center gap-2 text-[13px] text-ink-3">
                    <span className="font-semibold text-ink-2">{KIND[m.kind] ?? m.kind}</span>
                    {m.reference && <span>· {m.reference}</span>}
                    <span>· {ago(m.created_at)}</span>
                  </p>
                  <p className="line-clamp-3 whitespace-pre-wrap text-[15px] leading-[22px] text-ink">{m.body}</p>
                  {m.email && (
                    <a href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: your message to Providia${m.reference ? ` (${m.reference})` : ""}`)}`} className="self-start text-[14px] font-semibold text-accent hover:underline">
                      Reply to {m.email}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel id="usage" title="This month">
          <ul className="flex flex-col gap-2 text-[15px]">
            {[
              ["Letters drafted", live?.usage.lettersThisMonth],
              ["Statement drafts", live?.usage.draftsThisMonth],
              ["Interview sessions", live?.usage.features.interview],
              ["Statement checks", live?.usage.features["statement-check"]],
              ["CV roles polished", live?.usage.features.cv],
              ["Referee links (approved)", live ? `${live.usage.shares} (${live.usage.signed})` : undefined],
              ["Reminder emails, 7 days", live?.usage.emails7.reminders],
              ["Digest emails, 7 days", live?.usage.emails7.digest],
              ["Confirmed referrals", live?.people.referrals],
            ].map(([label, v]) => (
              <li key={label as string} className="flex justify-between gap-3">
                <span className="text-ink-2">{label}</span>
                <span className="tabular font-semibold text-ink">{live ? (v ?? 0) : "–"}</span>
              </li>
            ))}
          </ul>
        </Panel>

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
