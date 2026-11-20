"use client";

import { Check, Circle, ExternalLink, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { Opportunity } from "@/data";
import { useHydrated, useStore, type State } from "@/lib/store";
import { buildApplicationOsPlan } from "@/lib/intel/application-os";
import { ApplicationDetail } from "./ApplicationDetail";
import { daysLeftOf, oppFor, requirementStates } from "./model";
import { ws } from "./actions";

const selApps = (s: State) => s.applications;
const selVault = (s: State) => s.vault;
const selLetters = (s: State) => s.letters;
const selProfile = (s: State) => s.profile;
const selCv = (s: State) => s.cv;

const PORTAL_REVIEW = "m9:portal-reviewed";
const FINAL_REVIEW = "m9:final-reviewed";

export function ApplicationOS({ id, opportunities = [] }: { id: string; opportunities?: readonly Opportunity[] }) {
  const hydrated = useHydrated();
  const app = useStore(selApps).find((a) => a.id === id);
  const vault = useStore(selVault);
  const letters = useStore(selLetters);
  const profile = useStore(selProfile);
  const cv = useStore(selCv);

  if (!hydrated || !app) return <ApplicationDetail id={id} opportunities={opportunities} />;
  const opp = oppFor(app.oppId, opportunities);
  const states = requirementStates(app, opp, vault, letters, profile, cv);
  const daysRemaining = daysLeftOf(opp.deadline);
  const isClosed = daysRemaining !== null && daysRemaining < 0;
  const unavailable = opp.missing || isClosed;
  const plan = buildApplicationOsPlan({
    status: app.status,
    daysLeft: daysRemaining,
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

  // Saved work stays editable, but a missing/expired official cycle must not
  // advertise portal review, final approval or submission as the next step.
  const nextIsSubmission = ["portal-review", "final-review", "submit"].includes(plan.next.kind);
  const displayNext = unavailable && nextIsSubmission
    ? { label: "Review saved preparation", detail: opp.missing
        ? "The listing is unavailable or withdrawn. Your drafts remain safe; find a current official cycle before applying."
        : "This deadline has passed. Keep your preparation and find a current official application cycle." }
    : plan.next;

  const nextHref = (() => {
    if (plan.next.kind !== "requirement") return null;
    if (plan.next.requirementKind === "statement") return `/app/applications/${app.id}/statement`;
    if (plan.next.requirementKind === "letter") return `/app/letters/new?app=${app.id}`;
    if (plan.next.requirementKind === "vault") return `/app/vault?add=${plan.next.requirementKey}&app=${app.id}`;
    return null;
  })();

  return (
    <div className="space-y-8">
      <section className="mx-auto max-w-2xl rounded-xl bg-surface p-5 shadow-1 sm:p-6" aria-labelledby="m9-os-title">
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-accent-soft text-accent-soft-ink">
            <ShieldCheck aria-hidden className="size-5" strokeWidth={1.8} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-[700] uppercase tracking-[0.08em] text-ink-3">Application OS · M9</p>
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
          <p className="mt-1 text-[17px] font-[680] text-ink">{displayNext.label}</p>
          <p className="mt-1 text-[14px] leading-5 text-ink-3">{displayNext.detail}</p>

          <div className="mt-4 flex flex-wrap gap-2">
            {nextHref && <Button href={nextHref}>{plan.next.label}</Button>}
            {opp.missing && <Button href="/app/explore" variant="secondary">Find the current official listing</Button>}
            {isClosed && <Button href="/app/explore" variant="secondary">Find a current application cycle</Button>}
            {isClosed && <span role="status" className="text-[13px] text-ink-3">This deadline has passed. Submission progression is disabled for this cycle.</span>}
            {(plan.next.kind === "requirements-check" || plan.next.kind === "deadline-check") && !opp.missing && !isClosed && Boolean(opp.officialUrl) && (
              <a href={opp.officialUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-accent px-4 text-[15px] font-semibold text-accent-ink shadow-accent">
                <ExternalLink aria-hidden className="size-4" /> Check official page
              </a>
            )}
            {plan.next.kind === "portal-review" && !opp.missing && !isClosed && Boolean(opp.officialUrl) && (
              <>
                <a href={opp.officialUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-accent px-4 text-[15px] font-semibold text-accent-ink shadow-accent">
                  <ExternalLink aria-hidden className="size-4" /> Open official portal
                </a>
                <Button variant="secondary" onClick={() => ws.setChecked(app.id, PORTAL_REVIEW, true)}>I reviewed it</Button>
              </>
            )}
            {plan.next.kind === "final-review" && !unavailable && <Button onClick={() => ws.setChecked(app.id, FINAL_REVIEW, true)}>Final review complete</Button>}
            {plan.next.kind === "submit" && !unavailable && <Button href={`/app/applications/${app.id}`}>Continue to submission</Button>}
            {plan.next.kind === "track" && <Button href="/app/applications">Back to Funding</Button>}
          </div>
        </div>

        {plan.blockers.length > 0 && (
          <p className="mt-3 text-[13px] leading-5 text-ink-3">{plan.blockers.length} requirement{plan.blockers.length === 1 ? "" : "s"} still block final review. Canonical readiness remains the source of truth.</p>
        )}
      </section>

      <ApplicationDetail id={id} opportunities={opportunities} />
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
