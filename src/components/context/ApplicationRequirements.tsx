"use client";
import { useMemo, useState } from "react";
import { ArrowRight, Check, Circle, Clock3, ExternalLink, Lock } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { applicationReadiness } from "@/domain/actions/nba";
import { whyWeAsk } from "@/domain/requirements/resolver";
import type { ResolvedRequirement } from "@/domain/requirements/types";
import { getOpportunity } from "@/data";
import { resolveForApplication } from "@/lib/context-bridge";
import { useStore, type State } from "@/lib/store";
import { cn } from "@/lib/cn";

const selProfile = (s: State) => s.profile;
const selSaved = (s: State) => s.saved;
const selApps = (s: State) => s.applications;
const selVault = (s: State) => s.vault;
const selCv = (s: State) => s.cv;
const selLetters = (s: State) => s.letters;

const STATUS_LABEL: Record<ResolvedRequirement["status"], string> = {
  satisfied: "Ready", missing: "Needed", incomplete: "In progress", needs_verification: "Check this", not_applicable: "Later", waiting_external: "Waiting", blocked: "Not yet",
};

/**
 * What this application still needs, in plain words, each with one action that opens the right localised workflow
 * (SMART_ACTIONS_V1). Rules come from src/domain/requirements; nothing here knows about countries.
 */
export function ApplicationRequirements({ appId }: { appId: string }) {
  const profile = useStore(selProfile);
  const saved = useStore(selSaved);
  const applications = useStore(selApps);
  const vault = useStore(selVault);
  const cv = useStore(selCv);
  const letters = useStore(selLetters);
  const app = applications.find((a) => a.id === appId) ?? null;
  const opp = app ? getOpportunity(app.oppId) : undefined;
  const [openWhy, setOpenWhy] = useState<string | null>(null);

  const resolved = useMemo(() => (app && opp ? resolveForApplication({ profile, saved, applications, vault, cv, letters }, opp, app) : []), [app, opp, profile, saved, applications, vault, cv, letters]);
  if (!app || !opp) return null;

  const scope = resolved.filter((r) => r.requirement.scope === "scholarship" && r.status !== "not_applicable");
  const ready = applicationReadiness(resolved);
  const later = resolved.filter((r) => r.requirement.scope === "visa" && r.status !== "satisfied");

  return (
    <section aria-labelledby="req-title" className="mx-auto max-w-2xl rounded-xl bg-surface p-5 shadow-1 sm:p-6" data-testid="application-requirements">
      <h2 id="req-title" className="text-[20px] font-[720] leading-7 tracking-[-0.02em] text-ink">{ready.total ? `${ready.ready} of ${ready.total} ready` : "What this application needs"}</h2>
      <p className="mt-1 text-[14px] leading-5 text-ink-3">{ready.next ? `Next: ${ready.next.action?.title ?? ready.next.requirement.label}.` : ready.total && ready.ready === ready.total ? "Everything Providia can help with is ready. You apply on the official website." : "Add what this application asks for. Check the official page for anything marked unconfirmed."}</p>
      <ul className="mt-4 divide-y divide-line">
        {scope.map((r) => {
          const why = whyWeAsk(r);
          const Icon = r.status === "satisfied" ? Check : r.status === "waiting_external" ? Clock3 : r.status === "blocked" ? Lock : Circle;
          return (
            <li key={r.requirement.id} className="py-3.5">
              <div className="flex items-start gap-3">
                <span aria-hidden className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-full", r.status === "satisfied" ? "bg-accent-soft text-accent-soft-ink" : "bg-surface-2 text-ink-3")}>
                  <Icon className="size-3.5" strokeWidth={2.2} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-[600] leading-5 text-ink">
                    {r.requirement.label} <span className="sr-only">: </span>
                    <span className="ml-1 text-[12px] font-[650] uppercase tracking-[0.05em] text-ink-3">{STATUS_LABEL[r.status]}</span>
                    {r.certainty !== "confirmed" && r.status !== "satisfied" && <span className="ml-1 text-[12px] font-medium text-ink-3">· Check the official page</span>}
                  </p>
                  <p className="mt-0.5 text-[14px] leading-5 text-ink-3">{r.reason}</p>
                  <button type="button" onClick={() => setOpenWhy(openWhy === r.requirement.id ? null : r.requirement.id)} aria-expanded={openWhy === r.requirement.id} className="mt-1 inline-flex min-h-11 items-center text-[13px] font-semibold text-accent-soft-ink hover:underline sm:min-h-8">Why does Providia need this?</button>
                  {openWhy === r.requirement.id && (
                    <p className="rounded-md bg-surface-2 p-3 text-[13px] leading-5 text-ink-2">
                      {why.text}{" "}
                      {why.sourceUrl && <a href={why.sourceUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent-soft-ink underline">View official source</a>}
                      {why.hedge && !why.sourceUrl && "This is a usual requirement, not confirmed for this scholarship."}
                    </p>
                  )}
                  {r.action && r.status !== "satisfied" && (
                    <div className="mt-2">
                      {r.action.external ? (
                        <a href={r.action.route} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-[14px] font-semibold text-accent-soft-ink hover:underline">{r.action.title} <ExternalLink aria-hidden className="size-3.5" /></a>
                      ) : r.status === "blocked" || r.status === "waiting_external" ? (
                        <p className="text-[13px] leading-5 text-ink-3">{r.action.explanation}</p>
                      ) : (
                        <Button href={r.action.route} size="sm" variant={r === ready.next ? "primary" : "secondary"} iconRight={<ArrowRight aria-hidden className="size-4" />}>{r.action.title}</Button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {later.length > 0 && <p className="mt-3 rounded-md bg-surface-2 p-3 text-[13px] leading-5 text-ink-3">Later, for a visa rather than this scholarship: {later.map((r) => r.requirement.label.toLowerCase()).join(", ")}. Providia will remind you then.</p>}
    </section>
  );
}
