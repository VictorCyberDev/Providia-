"use client";
import Link from "next/link";
import { OPPORTUNITIES } from "@/data/opportunities";
import { useState } from "react";
import { countryName } from "@/data";
import { useHydrated } from "@/lib/store";
import { useLetterheadRequests, useLetterheads } from "@/lib/letterheads";
import { Panel } from "./Panel";
import { BriefPanel } from "./GrowthPages2";
import { ago, useAdmin, type AdminSummary } from "@/lib/adminApi";

const KIND: Record<string, string> = { support: "Support", "privacy-complaint": "Privacy complaint", "scam-report": "Scam report", "listing-report": "Listing report" };

function Stat({ label, value, sub, id, href }: { label: string; value: number | string; sub?: string; id?: string; href?: string }) {
  return (
    <div className="rounded-lg bg-surface p-4 shadow-1">
      <p className="text-[13px] text-ink-3">{href ? <Link href={href} className="underline-offset-2 hover:underline">{label} →</Link> : label}</p>
      <p className="tabular mt-1 text-[26px] font-[720] tracking-[-0.02em] text-ink" data-testid={id}>
        {value}
      </p>
      {sub && <p className="mt-0.5 text-[12px] leading-4 text-ink-3">{sub}</p>}
    </div>
  );
}

const day = (iso: string) => Math.floor(new Date(`${iso}T00:00:00Z`).getTime() / 86_400_000);
const fmt = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Admin overview. Source labels are explicit because operational DB data and the published deployment snapshot are intentionally different layers. */
export function Overview() {
  const hydrated = useHydrated();
  const library = useLetterheads({ admin: true });
  const requests = useLetterheadRequests();
  const { data: live, state } = useAdmin<AdminSummary>("/api/admin/summary");
  const n = (v: number | undefined) => (live ? (v ?? 0) : "–");
  const [today] = useState(() => Math.floor(Date.now() / 86_400_000));
  const closing = OPPORTUNITIES.filter((o) => o.deadline && day(o.deadline) - today <= 7 && day(o.deadline) >= today);
  const byLevel = (["secondary", "undergraduate", "postgraduate"] as const).map((l) => ({ l, n: OPPORTUNITIES.filter((o) => o.levels.includes(l)).length }));

  const stats: Array<{ label: string; value: number | string; sub: string; id?: string }> = [
    { label: "Published opportunities", value: OPPORTUNITIES.length, sub: "Current deployment snapshot", id: "live-count" },
    { label: "Waiting to check", value: n(live?.collector.queued), sub: "Live collector database" },
    { label: "New in snapshot", value: OPPORTUNITIES.filter((o) => o.badges.includes("new")).length, sub: "Current deployment snapshot" },
    { label: "Closing in 7 days", value: closing.length, sub: "Current deployment snapshot" },
    { label: "Letterheads", value: library.length, sub: "Admin letterhead library" },
    { label: "Letterhead requests", value: hydrated ? requests.length : "–", sub: "Admin letterhead library" },
  ];

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-[28px] font-[720] leading-[34px] tracking-[-0.03em] text-ink">Overview</h1>
        <p className="mt-1 text-[15px] text-ink-3">Operational figures use their real source: accounts, usage, collector and errors come from Supabase; published opportunity counts come from the current deployment snapshot.</p>
      </header>

      {state === "offline" && <p className="rounded-md bg-surface-2 px-4 py-3 text-[14px] text-ink-3">People and usage figures appear when the site is connected to Supabase.</p>}
      {state === "error" && <p className="rounded-md bg-warning-soft px-4 py-3 text-[14px] text-warning">Couldn’t load the live figures. Refresh to try again.</p>}

      <BriefPanel />

      <section aria-label="People" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Stat label="Accounts" value={n(live?.people.total)} sub={live ? `+${live.people.new7} this week · Supabase Auth` : "Supabase Auth"} id="people-total" href="/admin/users" />
        <Stat label="Active this week" value={n(live?.people.active7)} sub="Supabase Auth · last 7 days" />
        <Stat label="Plus access" value={n(live?.people.plusAccess)} sub="Includes trials, grants and rewards: not payment" id="plus-access" href="/admin/users?access=plus" />
        <Stat label="Real active payers" value={n(live?.people.realActivePayers)} sub="Verified payment, unrefunded, still running" id="real-payers" href="/admin/users?payer=1" />
        <Stat label="AI requests today" value={n(live?.usage.aiToday)} sub="AI usage database" />
        <Stat label="Messages this week" value={n(live?.inbox.last7)} sub={live ? `Inbox database · ${live.errors.last24} errors in 24 h` : "Inbox database"} />
      </section>

      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {stats.map((s) => (
          <Stat key={s.label} label={s.label} value={s.value} sub={s.sub} id={s.id} />
        ))}
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Panel id="acquisition" title="Where signups come from" meta="First touch recorded at signup. Accounts created before tracking began are shown as unknown, not guessed.">
          {!live ? (
            <p className="text-[14px] text-ink-3">–</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line text-[14px]">
              {Object.entries(live.people.acquisition.byChannel)
                .sort((a, b) => b[1] - a[1])
                .map(([ch, c]) => (
                  <li key={ch} className="flex justify-between py-2">
                    <span>{ch.replace(/_/g, " ")}</span>
                    <span className="tabular font-semibold">{c}</span>
                  </li>
                ))}
              <li className="flex justify-between py-2 text-ink-3">
                <span>unknown (no touch recorded)</span>
                <span className="tabular font-semibold">{live.people.acquisition.unknown}</span>
              </li>
            </ul>
          )}
        </Panel>

        <Panel id="inbox" title="Messages" meta="Support, privacy complaints and reports from the live inbox database. Each one is also emailed to you.">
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
        <Panel id="usage" title="This month" meta="Live usage counters from Supabase.">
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

        <Panel id="closing" title="Closing soon" meta="Deadlines in the next 7 days from the current published deployment snapshot.">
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
        <Panel id="levels" title="By level" meta="Current published deployment snapshot.">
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
