"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { MessageCircleQuestion } from "lucide-react";
import { Badge, type Tone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { StateView } from "@/components/ui/States";
import type { Diagnosis, CourseOffer, EvidenceRecord } from "@/domain/career/types";
import { assessCareerMatch, type CareerMatch, type CareerProfile } from "@/domain/launch/match";
import { nextBestLaunchAction, type LaunchAction, type NbaEnrollment } from "@/domain/launch/nba";
import { toCareerOpportunity } from "@/domain/launch/opportunity";
import type { InterviewState } from "@/domain/launch/interview-progress";
import type { LaunchFacts, LaunchPrefs } from "@/domain/launch/types";
import type { Opportunity } from "@/data/types";
import { intelProfileOf } from "@/lib/intel/profile";
import { nbaApplication, osPlanFor, readinessFor } from "@/lib/launch/application";
import { actions, useHydrated, useStore, type State } from "@/lib/store";
import { OpportunityCard } from "./OpportunityCard";
import { ProfileEditor } from "./ProfileEditor";

const selProfile = (s: State) => s.profile;
const selPersonalise = (s: State) => s.consents.personalise.on;
const selSaved = (s: State) => s.saved;
const selApps = (s: State) => s.applications;
const selVault = (s: State) => s.vault;
const selLetters = (s: State) => s.letters;
const selCv = (s: State) => s.cv;

export interface LaunchProps {
  mode: "ready" | "signed-out" | "offline" | "error";
  today: string;
  opportunities: Opportunity[];
  interviewIn: Record<string, boolean>;
  skillNames: Record<string, string>;
  data: null | {
    goal: { roleId: string; roleName: string } | null;
    diagnosis: Diagnosis | null;
    evidence: EvidenceRecord[];
    catalog: CourseOffer[];
    enrollments: NbaEnrollment[];
    profile: { facts: LaunchFacts; prefs: LaunchPrefs; stated: boolean };
    interviews: InterviewState;
  };
}

const BUCKETS: Array<{ key: CareerMatch["bucket"]; title: string; blurb: string }> = [
  { key: "qualified-now", title: "Qualified now", blurb: "Your evidence meets every must-have skill the official page states." },
  { key: "almost-there", title: "Almost there", blurb: "Each missing must-have skill is one level of real evidence away." },
  { key: "not-yet", title: "Not yet", blurb: "One or more must-have skills need more evidence first." },
  { key: "requirements-unknown", title: "Skills not stated", blurb: "The official page does not state the skills, so Providia does not judge them." },
  { key: "not-eligible", title: "Not open to you", blurb: "A stated requirement rules these out. They are shown so nothing is hidden." },
];

const LABEL: Record<DiagnosisLabel, { tone: Tone; text: string }> = {
  Ready: { tone: "success", text: "Ready" },
  Building: { tone: "info", text: "Building" },
  "Needs Evidence": { tone: "warning", text: "Needs evidence" },
  "Missing Skill": { tone: "danger", text: "Missing skill" },
};
type DiagnosisLabel = Diagnosis["label"];

function NbaCard({ a, onStart, primary }: { a: LaunchAction; onStart: (oppId: string) => void; primary?: boolean }) {
  const isApply = a.kind === "apply" && a.target.type === "opportunity" && a.target.id;
  return (
    <div className={primary ? "rounded-lg bg-surface p-5 shadow-2 sm:p-6" : "rounded-lg bg-surface p-4 shadow-1"} data-testid={primary ? "launch-nba-primary" : "launch-nba-next"} data-kind={a.kind} data-tier={a.tier}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={a.urgent ? "danger" : "neutral"}>{a.urgent ? "Urgent · " : ""}{a.tierLabel}</Badge>
      </div>
      <h3 className={primary ? "mt-2 text-[20px] font-[680] leading-7 text-ink" : "mt-2 text-[16px] font-[650] leading-6 text-ink"}>{a.title}</h3>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-[14px] leading-5 text-ink-2">
        {a.because.map((r, i) => (
          <li key={i}>{r}</li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        {isApply ? (
          <Button size="sm" onClick={() => onStart(a.target.id!)}>Start application</Button>
        ) : a.href && a.href.startsWith("/") ? (
          <Button size="sm" variant={primary ? "primary" : "secondary"} href={a.href}>{linkLabel(a)}</Button>
        ) : a.href ? (
          <a href={a.href} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center rounded-sm px-4 text-[15px] font-semibold text-accent-soft-ink hover:bg-accent-soft">Open the official page</a>
        ) : null}
      </div>
    </div>
  );
}

const linkLabel = (a: LaunchAction): string =>
  ({ complete_course: "Open the course", finish_prerequisite: "Open the course", verify_evidence: "Go to Proof", strengthen_project: "Go to Proof", practise_interview: "Practise the interview", set_goal: "Choose a goal", request_recommendation: "Open the application", prepare_document: "Open the application", review_application: "Open the application", apply: "Open the application", check_official_page: "Open the application", complete_profile: "Add your details", wait_for_source_fact: "Open the application", no_course_available: "Open" })[a.kind];

export function LaunchDashboard(props: LaunchProps) {
  const router = useRouter();
  const hydrated = useHydrated();
  const profile = useStore(selProfile);
  const personalise = useStore(selPersonalise);
  const saved = useStore(selSaved);
  const apps = useStore(selApps);
  const vault = useStore(selVault);
  const letters = useStore(selLetters);
  const cv = useStore(selCv);
  const ready = props.mode === "ready" && props.data !== null;
  const [stated, setStated] = useState(props.data?.profile ?? null);

  const careers = useMemo(() => props.opportunities.flatMap((o) => { const c = toCareerOpportunity(o); return c ? [c] : []; }), [props.opportunities]);
  const byId = useMemo(() => new Map(careers.map((c) => [c.o.id, c])), [careers]);
  const name = (id: string) => props.skillNames[id] ?? id;

  const computed = useMemo(() => {
    if (!hydrated) return null;
    const ctx = { vault, letters, cv, today: props.today };
    const careerProfile: CareerProfile = {
      intel: intelProfileOf(profile, personalise),
      facts: stated?.facts ?? { rightToWork: null, languages: null, experienceMonths: null, completedDegree: null, willingToRelocate: null },
      prefs: stated?.prefs ?? { workModes: null, paidOnly: null },
      evidence: props.data?.evidence ?? [],
    };
    const matches = careers.map((c) => {
      const app = apps.find((a) => a.oppId === c.o.id) ?? null;
      return { c, m: assessCareerMatch({ c, profile: careerProfile, today: props.today, readiness: readinessFor(c.o, app, ctx), skillName: name }) };
    });
    const careerApps = apps.flatMap((a) => { const c = byId.get(a.oppId); return c ? [{ a, c }] : []; });
    const nba = ready && props.data
      ? nextBestLaunchAction({
          today: props.today,
          goal: props.data.goal,
          diagnosis: props.data.diagnosis,
          catalog: props.data.catalog,
          evidence: props.data.evidence,
          enrollments: props.data.enrollments,
          opportunities: matches.map(({ c, m }) => ({ c, match: m })),
          saved,
          applications: careerApps.map(({ a, c }) => nbaApplication(c, a, ctx, props.interviewIn[c.o.id] ?? false)),
          interviews: props.data.interviews,
          skillName: name,
        })
      : null;
    const appRows = careerApps.map(({ a, c }) => ({ a, c, plan: osPlanFor(c.o, a, ctx) }));
    return { matches, nba, appRows };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, careers, byId, profile, personalise, saved, apps, vault, letters, cv, stated, props.data, props.today, props.interviewIn, ready]);

  const start = (oppId: string) => {
    const id = actions.startApplication(oppId);
    router.push(`/app/applications/${id}`);
  };

  if (!hydrated || !computed) return <div className="h-40" aria-busy="true" />;
  const { matches, nba, appRows } = computed;
  const d = props.data;

  return (
    <div className="space-y-10" data-testid="launch-dashboard">
      {props.mode !== "ready" && (
        <StateView
          tone={props.mode === "error" ? "danger" : "warning"}
          compact
          title={props.mode === "signed-out" ? "Sign in to compare your evidence" : props.mode === "offline" ? "Accounts are not available here" : "Your career data could not be loaded"}
          body={props.mode === "error" ? "Nothing has been assumed about you. Try again in a moment." : "You can still see which opportunities are open and whether you meet their stated requirements. Skill comparisons, your goal and next steps need your learning record."}
          action={props.mode === "signed-out" ? <Button size="md" href="/auth">Sign in</Button> : undefined}
        />
      )}

      {ready && d && (
        <section aria-labelledby="goal-title" className="rounded-lg bg-surface p-5 shadow-1 sm:p-6">
          <h2 id="goal-title" className="text-[13px] font-semibold uppercase tracking-[0.07em] text-ink-3">Your career goal</h2>
          {d.goal && d.diagnosis ? (
            <div className="mt-2">
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-[22px] font-[700] tracking-[-0.02em] text-ink">{d.goal.roleName}</p>
                <Badge tone={LABEL[d.diagnosis.label].tone}>{LABEL[d.diagnosis.label].text}</Badge>
                <Badge tone="outline">{d.diagnosis.coverage}% of requirements covered</Badge>
              </div>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[14px] leading-5 text-ink-2">
                {d.diagnosis.explanation.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
              <p className="mt-2 text-[13px] leading-5 text-ink-3">Readiness describes how far your evidence reaches this role’s requirements. It is not a chance of being hired.</p>
            </div>
          ) : (
            <p className="mt-2 text-[15px] leading-6 text-ink-2">You have not chosen a role to work toward yet. <Link href="/app/learn" className="font-[600] text-accent-soft-ink underline">Choose one</Link> and your plan will follow its stated requirements.</p>
          )}
        </section>
      )}

      {nba && (
        <section aria-labelledby="nba-title" className="space-y-3">
          <h2 id="nba-title" className="text-[20px] font-[680] tracking-[-0.02em] text-ink">Next best action</h2>
          {nba.primary ? (
            <>
              <NbaCard a={nba.primary} onStart={start} primary />
              {nba.queue.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-[14px] font-[600] text-accent-soft-ink">After that ({nba.queue.length})</summary>
                  <div className="mt-3 grid gap-3">
                    {nba.queue.map((a, i) => (
                      <NbaCard key={`${a.kind}-${a.target.id}-${i}`} a={a} onStart={start} />
                    ))}
                  </div>
                </details>
              )}
            </>
          ) : (
            <p className="text-[15px] text-ink-3">Nothing needs your attention right now.</p>
          )}
        </section>
      )}

      {appRows.length > 0 && (
        <section aria-labelledby="apps-title" className="space-y-3">
          <h2 id="apps-title" className="text-[20px] font-[680] tracking-[-0.02em] text-ink">Your applications</h2>
          <ul className="grid gap-3">
            {appRows.map(({ a, c, plan }) => (
              <li key={a.id} className="rounded-lg bg-surface p-4 shadow-1" data-testid="launch-application">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[12px] font-[700] uppercase tracking-[0.07em] text-ink-3">{c.kindLabel} · {a.status === "saved" ? "saved" : a.status === "in-progress" ? "in progress" : a.status === "submitted" ? "submitted" : "decision"}</p>
                    <p className="mt-1 text-[16px] font-[650] text-ink">{c.o.shortTitle || c.o.title}</p>
                    <p className="mt-1 text-[14px] leading-5 text-ink-3">{plan.next.label}. {plan.requirementsDone} of {plan.requirementsTotal} requirements ready.</p>
                  </div>
                  <Button size="sm" variant="secondary" href={`/app/applications/${a.id}`}>Open</Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="opps-title" className="space-y-6">
        <div>
          <h2 id="opps-title" className="text-[20px] font-[680] tracking-[-0.02em] text-ink">Opportunities</h2>
          <p className="mt-1 text-[14px] leading-5 text-ink-3">Internships, apprenticeships, graduate programmes, research placements, fellowships, grants and accelerators from the Providia catalogue. Each result shows eligibility, qualification, preferences and readiness separately.</p>
        </div>
        {matches.length === 0 && <StateView compact title="No career opportunities are listed yet" body="Providia lists only opportunities it has verified against an official page. None of these kinds is open in the catalogue right now." />}
        {ready
          ? BUCKETS.map((b) => {
              const rows = matches.filter(({ m }) => m.bucket === b.key).sort((x, y) => (x.m.priority?.order[4] ?? 1e9) - (y.m.priority?.order[4] ?? 1e9));
              if (!rows.length) return null;
              return (
                <div key={b.key} className="space-y-3" data-testid={`bucket-${b.key}`}>
                  <div>
                    <h3 className="text-[17px] font-[650] text-ink">{b.title} <span className="text-ink-3">({rows.length})</span></h3>
                    <p className="text-[14px] leading-5 text-ink-3">{b.blurb}</p>
                  </div>
                  <ul className="grid gap-3">
                    {rows.map(({ c, m }) => (
                      <OpportunityCard key={c.o.id} c={c} m={m} saved={saved.includes(c.o.id)} hasApplication={apps.some((a) => a.oppId === c.o.id)} showQualification onSave={() => actions.toggleSaved(c.o.id)} onStart={() => start(c.o.id)} />
                    ))}
                  </ul>
                </div>
              );
            })
          : (
            <ul className="grid gap-3">
              {matches.filter(({ m }) => m.lifecycle.open).map(({ c, m }) => (
                <OpportunityCard key={c.o.id} c={c} m={m} saved={saved.includes(c.o.id)} hasApplication={apps.some((a) => a.oppId === c.o.id)} showQualification={false} onSave={() => actions.toggleSaved(c.o.id)} onStart={() => start(c.o.id)} />
              ))}
            </ul>
          )}
        {(() => {
          const closed = matches.filter(({ m }) => m.bucket === "not-open");
          if (!closed.length) return null;
          return (
            <details data-testid="bucket-not-open">
              <summary className="cursor-pointer text-[14px] font-[600] text-ink-3">Closed, not yet open or not recently verified ({closed.length}). Never shown as open.</summary>
              <ul className="mt-3 grid gap-3">
                {closed.map(({ c, m }) => (
                  <OpportunityCard key={c.o.id} c={c} m={m} saved={saved.includes(c.o.id)} hasApplication={apps.some((a) => a.oppId === c.o.id)} showQualification={ready} onSave={() => actions.toggleSaved(c.o.id)} onStart={() => start(c.o.id)} />
                ))}
              </ul>
            </details>
          );
        })()}
      </section>

      {ready && d && (
        <section aria-labelledby="interview-title" className="rounded-lg bg-surface p-5 shadow-1 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-accent-soft text-accent-soft-ink"><MessageCircleQuestion aria-hidden className="size-5" /></span>
            <div className="min-w-0 flex-1">
              <h2 id="interview-title" className="text-[18px] font-[680] text-ink">Interview practice</h2>
              <p className="mt-1 text-[14px] leading-5 text-ink-3">
                {d.interviews.sessions === 0 ? "You have not done a practice interview yet." : `${d.interviews.sessions} completed session${d.interviews.sessions === 1 ? "" : "s"}${d.interviews.lastPracticedOn ? `, the last on ${d.interviews.lastPracticedOn}` : ""}.`} Practice shows how much of what a strong answer includes you covered. It is not evidence of skill.
              </p>
              <div className="mt-3">
                <Button size="sm" variant="secondary" href="/app/launch/interviews">Open interview practice</Button>
              </div>
            </div>
          </div>
        </section>
      )}

      {ready && stated && (
        <section id="profile" aria-labelledby="facts-title" className="space-y-3 scroll-mt-24">
          <h2 id="facts-title" className="text-[20px] font-[680] tracking-[-0.02em] text-ink">Your details for matching</h2>
          <div className="rounded-lg bg-surface p-5 shadow-1 sm:p-6">
            <ProfileEditor facts={stated.facts} prefs={stated.prefs} onSaved={(p) => setStated({ ...p, stated: true })} />
          </div>
        </section>
      )}
    </div>
  );
}

