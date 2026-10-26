"use client";
import { useState } from "react";
import { useAdmin } from "@/lib/adminApi";
import type { Group, Marketing } from "@/domain/marketing/compile";
import { BarList, Panel } from "./Panel";

const n = (v: number) => v.toLocaleString("en-GB");
const btn2 = "inline-flex min-h-11 items-center rounded-md border border-line px-3 text-[13px] font-semibold text-ink";

function csv(name: string, header: string[], rows: Array<Array<string | number>>) {
  const esc = (v: string | number) => `"${String(v).replaceAll('"', '""')}"`;
  const text = [header, ...rows].map((r) => r.map(esc).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = `providia-${name}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function GroupTable({ id, title, meta, label, groups, hidden, extra }: { id: string; title: string; meta: string; label: string; groups: Group[]; hidden: number; extra?: React.ReactNode }) {
  return (
    <Panel id={id} title={title} meta={meta} action={groups.length ? <button className={btn2} onClick={() => csv(id, [label, "Visitor-days", "Share %", "Converted visitor-days", "Conversion %", "Signed up", "Saved", "Started application", "Upgrade tap", "Checkout", "Paid"], groups.map((g) => [g.label, g.visitorDays, g.share, g.converted, g.conversionPct, g.stages.signup, g.stages.saved, g.stages.applied, g.stages.upgrade, g.stages.checkout, g.stages.paid]))}>Download CSV</button> : undefined}>
      {groups.length === 0 ? <p className="text-[14px] text-ink-3">Not enough traffic to report. Groups under 5 visitor-days are hidden.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[14px]">
            <caption className="sr-only">{title}</caption>
            <thead><tr><th scope="col" className="py-1.5 pr-3">{label}</th><th scope="col" className="py-1.5 pr-3 text-right">Visitor-days</th><th scope="col" className="py-1.5 pr-3 text-right">Share</th><th scope="col" className="py-1.5 pr-3 text-right">Converted</th><th scope="col" className="py-1.5 pr-3 text-right">Signed up</th><th scope="col" className="py-1.5 pr-3 text-right">Saved</th><th scope="col" className="py-1.5 pr-3 text-right">Applied</th><th scope="col" className="py-1.5 text-right">Paid</th></tr></thead>
            <tbody>{groups.map((g) => <tr key={g.key} className="border-t border-line"><th scope="row" className="py-1.5 pr-3 font-normal">{g.label}</th><td className="tabular py-1.5 pr-3 text-right">{n(g.visitorDays)}</td><td className="tabular py-1.5 pr-3 text-right">{g.share}%</td><td className="tabular py-1.5 pr-3 text-right font-semibold">{g.conversionPct}%</td><td className="tabular py-1.5 pr-3 text-right">{g.stages.signup}</td><td className="tabular py-1.5 pr-3 text-right">{g.stages.saved}</td><td className="tabular py-1.5 pr-3 text-right">{g.stages.applied}</td><td className="tabular py-1.5 text-right">{g.stages.paid}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      {hidden > 0 && <p className="text-[13px] text-ink-3">{hidden} smaller {hidden === 1 ? "group is" : "groups are"} hidden to protect privacy.</p>}
      {extra}
    </Panel>
  );
}

/** Admin › Marketing: who comes, from where, and what turns into sign-ups and payments. Sits beside Insights; it does not replace it. */
export function MarketingAdmin() {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const { data, state } = useAdmin<Marketing>(`/api/admin/marketing?days=${days}`);
  const m = data;
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-[720] leading-[34px] tracking-[-0.03em] text-ink">Marketing</h1>
          <p className="mt-1 max-w-[70ch] text-[15px] text-ink-3">Where visitors come from, which countries and channels turn into sign-ups and payments, and which pages convert. Insights still has the traffic and time-on-site detail.</p>
        </div>
        <div role="group" aria-label="Time window" className="flex gap-2">
          {([7, 30, 90] as const).map((d) => <button key={d} aria-pressed={days === d} onClick={() => setDays(d)} className={`min-h-11 rounded-md px-4 text-[14px] font-semibold ${days === d ? "bg-accent text-white" : "border border-line text-ink"}`}>{d} days</button>)}
        </div>
      </header>

      {state === "offline" && <p className="rounded-md bg-surface-2 px-4 py-3 text-[14px] text-ink-3">Marketing figures appear when the site is connected to Supabase.</p>}
      {state === "error" && <p className="rounded-md bg-warning-soft px-4 py-3 text-[14px] text-warning">Could not load the figures. Refresh to try again.</p>}
      {state === "loading" && <p className="text-[14px] text-ink-3">Loading…</p>}

      {m && (
        <>
          <p className="rounded-md bg-surface-2 px-4 py-3 text-[13px] text-ink-3">
            A <b>visitor-day</b> is one anonymous visitor on one day; Providia cannot link the same person across days. A conversion is credited to the day it happened, so people who visit on one day and sign up on another are under-counted. Groups under 5 are hidden.
            {m.truncated && " This window was capped: the oldest events are left out."}
          </p>

          <Panel id="summary" title={`Last ${m.days} days`} meta="Converted = a visitor-day that signed up, saved a scholarship, started an application, opened checkout or paid.">
            <dl className="grid grid-cols-2 gap-3 text-[14px] sm:grid-cols-4">
              {[["Visitor-days", n(m.totals.visitorDays)], ["Page views", n(m.totals.pageViews)], ["Converted visitor-days", n(m.totals.converted)], ["Conversion rate", `${m.totals.conversionPct}%`]].map(([l, v]) => (
                <div key={l} className="rounded-md bg-surface-2 p-3"><dt className="text-ink-3">{l}</dt><dd className="tabular text-[22px] font-bold text-ink">{v}</dd></div>
              ))}
            </dl>
          </Panel>

          {m.notes.length > 0 && (
            <Panel id="notes" title="What the numbers say" meta="Plain rules over the figures below, with a minimum sample so a tiny group never drives a conclusion.">
              <ul className="flex flex-col divide-y divide-line">{m.notes.map((x) => <li key={x.title} className="py-3"><p className="text-[15px] font-semibold text-ink">{x.title}</p><p className="text-[14px] text-ink-3">{x.body}</p></li>)}</ul>
            </Panel>
          )}

          <Panel id="funnel" title="Conversion steps" meta="Visitor-days that reached each step, as a share of all visitor-days and of the step before.">
            <table className="w-full text-left text-[14px]">
              <caption className="sr-only">Conversion steps</caption>
              <thead><tr><th scope="col" className="py-1.5 pr-3">Step</th><th scope="col" className="py-1.5 pr-3 text-right">Visitor-days</th><th scope="col" className="py-1.5 pr-3 text-right">Of all visitors</th><th scope="col" className="py-1.5 text-right">Of the step before</th></tr></thead>
              <tbody>{m.totals.stages.map((s) => <tr key={s.id} className="border-t border-line"><th scope="row" className="py-1.5 pr-3 font-normal">{s.label}</th><td className="tabular py-1.5 pr-3 text-right">{n(s.visitorDays)}</td><td className="tabular py-1.5 pr-3 text-right">{s.pctOfVisitors}%</td><td className="tabular py-1.5 text-right">{s.pctOfPrevious === null ? "–" : `${s.pctOfPrevious}%`}</td></tr>)}</tbody>
            </table>
          </Panel>

          <GroupTable id="countries" title="Visitors by country" meta="Where visitors are, and how many of them convert." label="Country" groups={m.countries} hidden={m.hidden.countries}
            extra={
              <div className="mt-2">
                <h3 className="text-[15px] font-bold text-ink">Registered users by country</h3>
                <p className="text-[13px] text-ink-3">From the country each person put on their profile. {n(m.registeredTotal.users)} accounts, {n(m.registeredTotal.withCountry)} with a country, {n(m.registeredTotal.plus)} on Plus now.</p>
                {m.registered.length === 0 ? <p className="mt-2 text-[14px] text-ink-3">Not enough accounts with a country to report.</p> : (
                  <table className="mt-2 w-full text-left text-[14px]">
                    <caption className="sr-only">Registered users by country</caption>
                    <thead><tr><th scope="col" className="py-1.5 pr-3">Country</th><th scope="col" className="py-1.5 pr-3 text-right">Users</th><th scope="col" className="py-1.5 pr-3 text-right">Share</th><th scope="col" className="py-1.5 text-right">On Plus now</th></tr></thead>
                    <tbody>{m.registered.map((r) => <tr key={r.key} className="border-t border-line"><th scope="row" className="py-1.5 pr-3 font-normal">{r.label}</th><td className="tabular py-1.5 pr-3 text-right">{n(r.users)}</td><td className="tabular py-1.5 pr-3 text-right">{r.sharePct}%</td><td className="tabular py-1.5 text-right">{r.plus >= 5 ? n(r.plus) : "fewer than 5"}</td></tr>)}</tbody>
                  </table>
                )}
                {m.hidden.registered > 0 && <p className="mt-1 text-[13px] text-ink-3">{m.hidden.registered} countries with fewer than 5 users are hidden.</p>}
              </div>
            } />
          <GroupTable id="channels" title="Channels" meta="Tagged links (utm_source) first, then the site that sent the visitor, otherwise direct or the installed app." label="Channel" groups={m.channels} hidden={m.hidden.channels} />
          <GroupTable id="campaigns" title="Campaigns" meta="Only links you tagged with utm_campaign. Tag every link you share to see which post or message worked." label="Campaign" groups={m.campaigns} hidden={m.hidden.campaigns} />
          <GroupTable id="devices" title="Devices" meta="Phone, tablet or desktop." label="Device" groups={m.devices} hidden={m.hidden.devices} />

          <div className="grid gap-6 xl:grid-cols-2">
            <Panel id="pages" title="Most visited pages" meta="Visitor-days per page, and conversions that happened on it.">
              {m.pages.length === 0 ? <p className="text-[14px] text-ink-3">Not enough traffic to report.</p> : (
                <table className="w-full text-left text-[14px]">
                  <caption className="sr-only">Most visited pages</caption>
                  <thead><tr><th scope="col" className="py-1.5 pr-3">Page</th><th scope="col" className="py-1.5 pr-3 text-right">Visitor-days</th><th scope="col" className="py-1.5 text-right">Conversions</th></tr></thead>
                  <tbody>{m.pages.map((p) => <tr key={p.path} className="border-t border-line"><th scope="row" className="break-all py-1.5 pr-3 font-normal">{p.path}</th><td className="tabular py-1.5 pr-3 text-right">{n(p.visitorDays)}</td><td className="tabular py-1.5 text-right">{p.conversions >= 5 ? n(p.conversions) : "fewer than 5"}</td></tr>)}</tbody>
                </table>
              )}
              {m.hidden.pages > 0 && <p className="text-[13px] text-ink-3">{m.hidden.pages} pages with under 5 visitor-days are hidden.</p>}
            </Panel>
            <Panel id="converting" title="Pages where conversions happen" meta="Sign-ups, saves, application starts, checkout opens and payments, by the page they happened on.">
              {m.convertingPages.length === 0 ? <p className="text-[14px] text-ink-3">Not enough conversions to report.</p> : <BarList label="Conversions by page" rows={m.convertingPages.map((p) => ({ label: p.path, value: p.conversions }))} />}
            </Panel>
          </div>

          <Panel id="trend" title="Day by day" meta="Visitor-days and how many converted.">
            {m.trend.length === 0 ? <p className="text-[14px] text-ink-3">No traffic in this window.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[420px] text-left text-[14px]">
                  <caption className="sr-only">Daily visitor-days and conversions</caption>
                  <thead><tr><th scope="col" className="py-1.5 pr-3">Date</th><th scope="col" className="py-1.5 pr-3 text-right">Visitor-days</th><th scope="col" className="py-1.5 text-right">Converted</th></tr></thead>
                  <tbody>{[...m.trend].reverse().slice(0, 30).map((t) => <tr key={t.date} className="border-t border-line"><th scope="row" className="py-1.5 pr-3 font-normal">{t.date}</th><td className="tabular py-1.5 pr-3 text-right">{n(t.visitorDays)}</td><td className="tabular py-1.5 text-right">{n(t.converted)}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
