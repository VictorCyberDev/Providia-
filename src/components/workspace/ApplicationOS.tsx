"use client";

import { Check, Circle, ExternalLink, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useHydrated, useStore, type State } from "@/lib/store";
import { buildApplicationOsPlan } from "@/lib/intel/application-os";
import { ApplicationDetail } from "./ApplicationDetail";
import { daysLeftOf, oppFor, requirementStates } from "./model";
import { ws } from "./actions";
import { flag } from "@/lib/flags";
import { ApplicationRequirements } from "@/components/context/ApplicationRequirements";
import { applicationReadiness } from "@/domain/actions/nba";
import { getOpportunity } from "@/data";
import { resolveForApplication } from "@/lib/context-bridge";

const selApps = (s: State) => s.applications;
const selVault = (s: State) => s.vault;
const selLetters = (s: State) => s.letters;
const selProfile = (s: State) => s.profile;
const selCv = (s: State) => s.cv;
const selUserId = (s: State) => s.user?.id;

const PORTAL_REVIEW = "m9:portal-reviewed";
const FINAL_REVIEW = "m9:final-reviewed";

export function ApplicationOS({ id }: { id: string }) {
  const hydrated = useHydrated();
  const app = useStore(selApps).find((a) => a.id === id);
  const vault = useStore(selVault);
  const letters = useStore(selLetters);
  const profile = useStore(selProfile);
  const cv = useStore(selCv);
  const uid = useStore(selUserId);

  if (!hydrated || !app) return <ApplicationDetail id={id} />;
  const opp = oppFor(app.oppId);
  const states = requirementStates(app, opp, vault, letters, profile, cv);
  const plan = buildApplicationOsPlan({
    status: app.status,
    daysLeft: daysLeftOf(opp.deadline),
    requirementsKnown: !opp.missing && opp.requirements.length > 0,
    portalReviewed: Boolean(app.checklist[PORTAL_REVIEW]),
    finalReviewed: Boolean(app.checklist[FINAL_REVIEW]),
    requirements: states.map((s) => ({
      key: s.req.doc,
      label: s.label,
      done: s.done,
      kind: s.kind,
      verify: s.verify,
      verified: s.verified,
    })),
  });

  const nextHref = (() => {
    if (plan.next.kind !== "requirement") return null;
    if (plan.next.requirementKind === "statement") return `/app/applications/${app.id}/statement`;
    if (plan.next.requirementKind === "letter") return `/app/letters/new?app=${app.id}`;
    if (plan.next.requirementKind === "vault") return `/app/vault?add=${plan.next.requirementKey}&app=${app.id}`;
    return null;
  })();

  const smart = flag("SMART_ACTIONS_V1", { id: uid });
  // ONE authoritative next step. With the new engine on, the legacy "Next best action" block only appears once every
  // requirement is ready (it then carries the portal and final review gates); before that, the requirements panel leads.
  const catalogOpp = getOpportunity(app.oppId);
  const rd = smart && catalogOpp ? applicationReadiness(resolveForApplication({ profile, saved: [], applications: [], vault, cv, letters }, catalogOpp, app)) : null;
  const showLegacyNext = !smart || !rd || (rd.total > 0 && rd.ready === rd.total);

  return (
    <div className="space-y-8">
      {smart && <ApplicationRequirements appId={app.id} />}
      {showLegacyNext && (
      <section className="mx-auto max-w-2xl rounded-xl bg-surface p-5 shadow-1 sm:p-6" aria-labelledby="m9-os-title">
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-accent-soft text-accent-soft-ink">
            <ShieldCheck aria-hidden className="size-5" strokeWidth={1.8} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-[700] uppercase tracking-[0.08em] text-ink-3">Your application</p>
            <h1 id="m9-os-title" className="mt-1 text-[22px] font-[720] leading-7 tracking-[-0.025em] text-ink">
              {plan.stage === "complete" ? "Submission confirmed" : "One application, one next action"}
            </h1>
            <p className="mt-1.5 text-[14px] leading-5 text-ink-3">
              Providia sequences the work. You stay in control of anything sent to the official provider.
            </p>
          </div>
        </div>

        <ol className="mt-5 grid grid-cols-3 gap-2" aria-label="Application execution gates">
          <Gate label="Requirements" done={plan.requirementsTotal > 0 && plan.requirementsDone === plan.requirementsTotal} />
          <Gate label="Portal review" done={Boolean(app.checklist[PORTAL_REVIEW])} />
          <Gate label="Final review" done={Boolean(app.checklist[FINAL_REVIEW])} />
        </ol>

        <div className="mt-5 rounded-lg bg-surface-2 p-4">
          <p className="text-[12px] font-[700] uppercase tracking-[0.06em] text-ink-3">Next best action</p>
          <p className="mt-1 text-[17px] font-[680] text-ink">{plan.next.label}</p>
          <p className="mt-1 text-[14px] leading-5 text-ink-3">{plan.next.detail}</p>

          <div className="mt-4 flex flex-wrap gap-2">
            {nextHref && <Button href={nextHref}>{plan.next.label}</Button>}
            {(plan.next.kind === "requirements-check" || plan.next.kind === "deadline-check") && (
              <a href={opp.officialUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-accent px-4 text-[15px] font-semibold text-accent-ink shadow-accent">
                <ExternalLink aria-hidden className="size-4" /> Check official page
              </a>
            )}
            {plan.next.kind === "portal-review" && (
              <>
                <a href={opp.officialUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-accent px-4 text-[15px] font-semibold text-accent-ink shadow-accent">
                  <ExternalLink aria-hidden className="size-4" /> Open official portal
                </a>
                <Button variant="secondary" onClick={() => ws.setChecked(app.id, PORTAL_REVIEW, true)}>I reviewed it</Button>
              </>
            )}
            {plan.next.kind === "final-review" && <Button onClick={() => ws.setChecked(app.id, FINAL_REVIEW, true)}>Final review complete</Button>}
            {plan.next.kind === "submit" && <Button href={`/app/applications/${app.id}`}>Continue to submission</Button>}
            {plan.next.kind === "track" && <Button href="/app/applications">Back to Funding</Button>}
          </div>
        </div>

        {plan.blockers.length > 0 && (
          <p className="mt-3 text-[13px] leading-5 text-ink-3">{plan.blockers.length} requirement{plan.blockers.length === 1 ? "" : "s"} still block final review. Canonical readiness remains the source of truth.</p>
        )}
      </section>
      )}

      <ApplicationDetail id={id} />
    </div>
  );
}

function Gate({ label, done }: { label: string; done: boolean }) {
  return (
    <li className="rounded-md border border-line bg-bg px-3 py-3">
      <span className="flex items-center gap-2 text-[13px] font-[650] text-ink">
        {done ? <Check aria-hidden className="size-4 text-success" /> : <Circle aria-hidden className="size-4 text-ink-3" />}
        {label}
      </span>
    </li>
  );
}
