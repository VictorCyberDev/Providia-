"use client";
import { useState } from "react";
import { AlertTriangle, CheckCircle2, CircleHelp, Clock, Search } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { AdminHeader } from "./AdminHeader";
import { BreachRegister } from "./BreachRegister";
import { DemoControls } from "./DemoControls";
import { EditorialQueue } from "./EditorialQueue";
import { BarList, Panel } from "./Panel";
import { CONSENT_RATES, DSRS, TOP_CONTENT, TRUST_QUEUE, opsCsv } from "./data";

type TrustState = Record<string, "open" | "reviewing" | "reverify">;

function TrustQueue() {
  const [st, setSt] = useState<TrustState>({});
  const open = TRUST_QUEUE.filter((t) => (st[t.id] ?? "open") === "open").length;
  return (
    <>
      <p className="-mt-2 text-[13px] text-ink-3">
        <span className="tabular font-semibold text-ink-2">{open} open</span> · SLA 24h · scam reports only (typos go to the content queue)
      </p>
      <div tabIndex={0} role="region" aria-label="Trust and safety queue (scrolls sideways)" className="-mx-5 overflow-x-auto px-5 sm:-mx-[22px] sm:px-[22px]">
        <table className="w-full min-w-[560px] text-left text-[14px]">
          <thead className="text-[12px] uppercase tracking-[0.04em] text-ink-3">
            <tr className="border-b border-line">
              <th scope="col" className="py-2 pr-3 font-semibold">Listing / report</th>
              <th scope="col" className="py-2 pr-3 font-semibold">Signals</th>
              <th scope="col" className="py-2 pr-3 font-semibold">Level</th>
              <th scope="col" className="py-2 text-right font-semibold">
                <span className="sr-only">Action</span>
              </th>
            </tr>
          </thead>
          <tbody className="[&>tr+tr]:border-t [&>tr+tr]:border-line">
            {TRUST_QUEUE.map((t) => {
              const s = st[t.id] ?? "open";
              return (
                <tr key={t.id}>
                  <th scope="row" className="py-3 pr-3 font-semibold">{t.listing}</th>
                  <td className="py-3 pr-3 text-ink-2">{t.signals}</td>
                  <td className="py-3 pr-3">
                    {t.level === "warning" ? (
                      <Badge tone="danger" icon={<AlertTriangle aria-hidden />}>
                        Warning
                      </Badge>
                    ) : (
                      <Badge tone="neutral" icon={<CircleHelp aria-hidden />}>
                        Unverified
                      </Badge>
                    )}
                  </td>
                  <td className="py-3 text-right">
                    {s === "open" ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setSt((x) => ({ ...x, [t.id]: t.action === "Review" ? "reviewing" : "reverify" }));
                          toast(t.action === "Review" ? "Assigned to you for review." : "Re-verification requested from the official source.");
                        }}
                      >
                        {t.action}
                      </Button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[13px] font-medium text-ink-3">
                        <CheckCircle2 aria-hidden className="size-4" strokeWidth={1.8} />
                        {s === "reviewing" ? "In review · you" : "Re-verify requested"}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function Ops() {
  return (
    <main id="main" className="mx-auto flex w-full max-w-[1320px] flex-col gap-6 px-4 pb-16 pt-5 sm:px-6 lg:px-10 lg:pt-8">
      <AdminHeader title="Content · Trust · Privacy" csvName="operations" csv={opsCsv} />

      <Panel id="content" title="Editorial queue" meta="AI-drafted articles awaiting human review">
        <EditorialQueue />
      </Panel>

      <div className="grid gap-4 2xl:grid-cols-2">
        <Panel title="Top content (30d)">
          <div tabIndex={0} role="region" aria-label="Top content (scrolls sideways)" className="-mx-5 overflow-x-auto px-5 sm:-mx-[22px] sm:px-[22px]">
            <table className="w-full min-w-[520px] text-left text-[14px]">
              <thead className="text-[12px] uppercase tracking-[0.04em] text-ink-3">
                <tr className="border-b border-line">
                  <th scope="col" className="py-2 pr-3 font-semibold">Page</th>
                  <th scope="col" className="py-2 pr-3 text-right font-semibold">Views</th>
                  <th scope="col" className="py-2 pr-3 text-right font-semibold">Start-application taps</th>
                  <th scope="col" className="py-2 text-right font-semibold">Ad revenue</th>
                </tr>
              </thead>
              <tbody className="tabular [&>tr+tr]:border-t [&>tr+tr]:border-line">
                {TOP_CONTENT.map((r) => (
                  <tr key={r.page}>
                    <th scope="row" className="py-3 pr-3 font-medium">{r.page}</th>
                    <td className="py-3 pr-3 text-right">{r.views.toLocaleString("en-GB")}</td>
                    <td className="py-3 pr-3 text-right">{r.taps === null ? <span aria-label="not applicable">—</span> : r.taps.toLocaleString("en-GB")}</td>
                    <td className="whitespace-nowrap py-3 text-right text-ink-3">[₦ amount]</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[13px] text-ink-3">Ads appear only on public articles and hubs, never in the app or next to warnings.</p>
        </Panel>

        <Panel id="trust" title="Trust & safety queue">
          <TrustQueue />
        </Panel>
      </div>

      <div id="privacy" className="grid scroll-mt-32 gap-4 lg:scroll-mt-6 xl:grid-cols-3">
        <Panel title="Consent analytics" meta="Accept rate · all regions · filter by country above">
          <BarList label="Consent accept rate by purpose" rows={CONSENT_RATES} max={100} format={(v) => `${v}%`} />
          <p className="text-[13px] leading-[18px] text-ink-3">Reject all and Accept all have equal prominence (A/B locked).</p>
          <Button
            variant="ghost"
            size="sm"
            className="self-start"
            icon={<Search strokeWidth={1.8} aria-hidden />}
            onClick={() => toast("Consent log search arrives in Phase 2. Each change is already logged with time, version, region and UI variant.", { tone: "info" })}
          >
            Search consent log →
          </Button>
        </Panel>

        <Panel title="Data-subject requests" meta="Deadlines, not just statuses">
          <ul className="flex flex-col text-[14px] [&>li+li]:border-t [&>li+li]:border-line">
            {DSRS.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                <span>
                  <b className="font-semibold">{d.kind}</b> <span className="tabular text-ink-3">{d.id}</span>
                </span>
                {d.done ? (
                  <Badge tone="success" icon={<CheckCircle2 aria-hidden />}>
                    Done
                  </Badge>
                ) : (
                  <Badge tone={d.urgent ? "warning" : "neutral"} icon={<Clock aria-hidden />}>
                    {d.due}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between rounded-sm bg-surface-2 px-3.5 py-3 text-[14px]">
            <span className="text-ink-2">Privacy complaints open</span>
            <b className="tabular text-[17px]">2</b>
          </div>
        </Panel>

        <Panel title="Breach register">
          <BreachRegister />
        </Panel>
      </div>

      <DemoControls />
    </main>
  );
}
