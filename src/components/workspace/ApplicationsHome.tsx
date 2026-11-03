"use client";
import { useMemo } from "react";
import { ArrowRight } from "lucide-react";
import { OpportunityVisual } from "@/components/opportunity/VisualCard";
import { Button } from "@/components/ui/Button";
import { daysLeft } from "@/components/opportunity/DeadlineChip";
import { getOpportunity, type Opportunity } from "@/data";
import { applicationReadiness } from "@/domain/actions/nba";
import { LIFECYCLE_LABEL, lifecycleOf } from "@/domain/applications/lifecycle";
import { visualIdentityFor } from "@/domain/visual/identity";
import { resolveForApplication } from "@/lib/context-bridge";
import { trackProduct } from "@/lib/product-events";
import { useHydrated, useStore, type State } from "@/lib/store";
import { useEffect } from "react";

const selApps = (s: State) => s.applications;
const selProfile = (s: State) => s.profile;
const selSaved = (s: State) => s.saved;
const selVault = (s: State) => s.vault;
const selCv = (s: State) => s.cv;
const selLetters = (s: State) => s.letters;

/**
 * Applications as the place people come back to: each card shows the scholarship, its deadline, "3 of 5 required items ready",
 * what is left, and one next action with Continue. Counts are of REQUIRED scholarship-stage items only; optional,
 * conditional-for-later and visa items never inflate or deflate them.
 */
export function ApplicationsHome() {
  const hydrated = useHydrated();
  const apps = useStore(selApps);
  const profile = useStore(selProfile);
  const saved = useStore(selSaved);
  const vault = useStore(selVault);
  const cv = useStore(selCv);
  const letters = useStore(selLetters);

  const rows = useMemo(() => {
    return apps.flatMap((a) => {
      const o = getOpportunity(a.oppId);
      if (!o) return [];
      let rd;
      try {
        rd = applicationReadiness(resolveForApplication({ profile, saved, applications: apps, vault, cv, letters }, o, a));
      } catch {
        // A resolver failure must never blank the list: show the application without a readiness line.
        rd = null;
      }
      return [{ a, o, rd, state: lifecycleOf({ status: a.status, ready: rd?.ready ?? 0, total: rd?.total ?? 0 }) }];
    });
  }, [apps, profile, saved, vault, cv, letters]);

  useEffect(() => {
    if (rows.length) trackProduct("application_viewed", { count: Math.min(rows.length, 20) });
  }, [rows.length]);

  if (!hydrated) return <div aria-busy="true" aria-label="Loading your applications" className="mx-auto max-w-3xl" />;
  const active = rows.filter((r) => r.state !== "applied" && r.state !== "result_pending" && r.state !== "successful" && r.state !== "unsuccessful" && r.state !== "withdrawn").sort((x, y) => daysLeft(x.o.deadline) - daysLeft(y.o.deadline));
  const done = rows.filter((r) => !active.includes(r));

  return (
    <div className="mx-auto max-w-3xl" data-testid="applications-home">
      <h1 className="text-[32px] font-[720] leading-9 tracking-[-0.03em] text-ink">Applications</h1>
      <p className="mt-1 text-[15px] text-ink-3">Pick up where you stopped. Providia shows what is left and what to do next.</p>

      {rows.length === 0 && (
        <div className="mt-6 rounded-xl bg-surface p-6 shadow-1" data-testid="applications-empty">
          <h2 className="text-[20px] font-[700] text-ink">No applications yet</h2>
          <p className="mt-1 text-[15px] text-ink-3">Start one from a scholarship you saved, or see your best matches.</p>
          <div className="mt-4 flex gap-2"><Button href="/app/explore?view=saved" size="md" variant="secondary">Your saved scholarships</Button><Button href="/app/explore" size="md">See your best matches</Button></div>
        </div>
      )}

      <ul className="mt-6 space-y-4">
        {active.map((r) => <Card key={r.a.id} r={r} />)}
      </ul>
      {done.length > 0 && (
        <section className="mt-8" aria-labelledby="apps-done">
          <h2 id="apps-done" className="mb-3 px-1 text-[17px] font-[700] text-ink">Submitted and finished</h2>
          <ul className="space-y-4">{done.map((r) => <Card key={r.a.id} r={r} />)}</ul>
        </section>
      )}
    </div>
  );
}

function Card({ r }: { r: { a: State["applications"][number]; o: Opportunity; rd: ReturnType<typeof applicationReadiness> | null; state: ReturnType<typeof lifecycleOf> } }) {
  const { a, o, rd, state } = r;
  const id = visualIdentityFor(o);
  const left = daysLeft(o.deadline);
  const remaining = rd ? rd.total - rd.ready : 0;
  const next = rd?.next?.action;
  const finished = state === "applied" || state === "result_pending" || state === "successful" || state === "unsuccessful" || state === "withdrawn";
  return (
    <li className="overflow-hidden rounded-xl bg-surface shadow-1" data-testid="application-card">
      <div className="flex">
        <OpportunityVisual id={id} o={o} className="hidden w-28 shrink-0 sm:block" />
        <div className="min-w-0 flex-1 space-y-1.5 p-4">
          <p className="text-[12px] font-[650] uppercase tracking-[0.05em] text-ink-3">{LIFECYCLE_LABEL[state]}</p>
          <h2 className="text-[18px] font-[680] leading-6 tracking-[-0.015em] text-ink">{o.title}</h2>
          <p className="text-[14px] text-ink-3">{left < 0 ? "Closed" : left === 0 ? "Closes today" : `Closes in ${left} ${left === 1 ? "day" : "days"}`}</p>
          {!finished && rd && rd.total > 0 && (
            <>
              <p className="text-[15px] font-[600] text-ink">{rd.ready} of {rd.total} required items ready{remaining > 0 ? <span className="font-normal text-ink-3"> · {remaining} left</span> : null}</p>
              <div role="progressbar" aria-label="Required items ready" aria-valuemin={0} aria-valuemax={rd.total} aria-valuenow={rd.ready} className="h-1.5 overflow-hidden rounded-full bg-surface-3"><div className="h-full rounded-full bg-accent transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${rd.pct}%` }} /></div>
            </>
          )}
          {!finished && (next ? <p className="text-[14px] text-ink-2">Next: {next.title}</p> : rd && rd.total > 0 && remaining === 0 ? <p className="text-[14px] text-ink-2">Next: continue on the official website</p> : null)}
          <div className="pt-1.5">
            <Button href={`/app/applications/${a.id}`} size="sm" iconRight={<ArrowRight aria-hidden className="size-4" />}>{finished ? "Open" : "Continue"}</Button>
          </div>
        </div>
      </div>
    </li>
  );
}
