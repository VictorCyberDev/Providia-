"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Check, ChevronRight, CircleDashed, CircleDot, HelpCircle } from "lucide-react";
import { Badge, type Tone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Empty } from "@/components/ui/Empty";
import { LevelLadder, levelWord } from "@/components/ui/LevelLadder";
import { Meter } from "@/components/ui/Meter";
import { Section } from "@/components/ui/Section";
import { SourceNote } from "@/components/ui/SourceNote";
import { Stamp } from "@/components/ui/Stamp";
import { UrgencyChip, urgencyOf } from "@/components/ui/UrgencyChip";
import { cn } from "@/lib/cn";
import { useCalmMotion } from "@/lib/motion";
import type { TwinSection, TwinState } from "@/domain/twin";
import { plural, shortDate } from "./format";
import { useRemembered } from "./useRemembered";

/**
 * Presentational modules for Mission Control (Home) and the Career Twin page. Each takes one TwinState section and renders it; none of them
 * decides anything. `detail` (the Twin page) adds the section's source and its "why" under the title; Home leaves them out and keeps the page calm.
 */
type Detail = { detail?: boolean };

const noteOf = (s: TwinSection<unknown>, detail?: boolean): ReactNode =>
  detail ? (
    <>
      <SourceNote label={s.source.label} asOf={s.source.asOf} /> · {s.why}
    </>
  ) : undefined;

const SIGN_IN = { href: "/login?next=%2Fapp", label: "Sign in" };

/** What to offer when a server-sourced section could not be loaded: sign in only when that is the actual reason. */
function unavailableAction(account: TwinState["account"]) {
  return account === "signed-out" ? SIGN_IN : null;
}

/* ---------------------------------------------------------------- journey */

const STATE_TEXT = { done: "done", current: "in progress", todo: "to do", unknown: "unknown" } as const;

export function JourneyStrip({ state, detail }: { state: TwinState["journey"]; detail?: boolean }) {
  const { stages, position } = state.data;
  const here = stages.find((s) => s.id === position);
  return (
    <section aria-labelledby="journey-h" data-testid="sec-journey" className="min-w-0">
      <h2 id="journey-h" className="sr-only">
        {state.title}
      </h2>
      <ol className="grid grid-cols-4 gap-x-1 gap-y-3 sm:grid-cols-8" aria-label="Your journey from finding an opportunity to advancing">
        {stages.map((s) => (
          <li key={s.id} data-stage={s.id} data-state={s.state}>
            <Link href={s.href} className="group flex min-h-11 flex-col items-center gap-1.5 rounded-md px-1 py-1 text-center">
              <span
                aria-hidden
                className={cn(
                  "grid size-7 place-items-center rounded-full text-ink-3 transition-colors duration-200",
                  s.state === "done" && "bg-accent text-accent-ink",
                  s.state === "current" && "bg-accent-soft text-accent-soft-ink shadow-[inset_0_0_0_2px_var(--pv-accent)]",
                  s.state === "todo" && "bg-surface-2",
                  s.state === "unknown" && "border border-dashed border-[var(--pv-line-strong)]",
                )}
              >
                {s.state === "done" ? <Check className="size-4" strokeWidth={2.6} /> : s.state === "current" ? <CircleDot className="size-4" strokeWidth={2.2} /> : s.state === "unknown" ? <HelpCircle className="size-4" strokeWidth={2} /> : <CircleDashed className="size-4" strokeWidth={2} />}
              </span>
              <span className={cn("text-[12px] font-[600] leading-4", s.state === "todo" || s.state === "unknown" ? "text-ink-3" : "text-ink")}>
                {s.label}
                <span className="sr-only">, {STATE_TEXT[s.state]}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      {here && (
        <p className="pv-meta mt-3 px-1" data-testid="journey-here">
          <span className="font-[600] text-ink-2">{here.label}:</span> {here.why}
        </p>
      )}
      {detail && (
        <ul className="mt-5 grid gap-2 sm:grid-cols-2">
          {stages.map((s) => (
            <li key={s.id} className="rounded-lg bg-surface p-3 shadow-1">
              <p className="text-[14px] font-[650] text-ink">
                {s.label} <span className="pv-meta font-[500]">· {STATE_TEXT[s.state]}</span>
              </p>
              <p className="pv-meta mt-0.5">{s.why}</p>
            </li>
          ))}
        </ul>
      )}
      {detail && <p className="pv-meta mt-3 px-1">{noteOf(state, true)}</p>}
    </section>
  );
}

/* ---------------------------------------------------------------- goal and readiness */

const LABEL_TONE: Record<string, { tone: Tone; text: string }> = {
  Ready: { tone: "success", text: "Ready" },
  Building: { tone: "info", text: "Building" },
  "Needs Evidence": { tone: "warning", text: "Needs evidence" },
  "Missing Skill": { tone: "danger", text: "Missing skill" },
};

export function GoalCard({ state, account, detail }: { state: TwinState["goal"]; account: TwinState["account"] } & Detail) {
  const g = state.data;
  const before = useRemembered(`pv:twin:coverage:${g.roleId ?? "none"}`, g.coverage);
  const change = g.coverage !== null && before !== null ? g.coverage - before : null;
  return (
    <Section id="goal" title={state.title} action={g.hasGoal ? { href: "/app/career", label: "Open Career" } : undefined} note={noteOf(state, detail)}>
      {state.availability === "unavailable" ? (
        <Empty title="Your goal is not available here" body={state.why} action={unavailableAction(account)} tone="warning" />
      ) : !g.hasGoal ? (
        <Empty title="Choose the role you are working toward" body="Pick one and your plan follows its stated requirements and your evidence. Without a goal Providia cannot say which skills matter, so it does not guess." action={{ href: "/app/career", label: "Choose a role" }} />
      ) : (
        <div data-testid="goal-known">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[22px] font-[700] leading-7 tracking-[-0.02em] text-ink">{g.roleName}</p>
            {g.label && <Badge tone={LABEL_TONE[g.label]?.tone ?? "neutral"}>{LABEL_TONE[g.label]?.text ?? g.label}</Badge>}
          </div>
          <div className="mt-4 flex items-center gap-3">
            <Meter value={(g.coverage ?? 0) / 100} from={before === null ? null : before / 100} label={`${g.roleName} requirement coverage`} />
            <span className="tabular shrink-0 text-[14px] font-[650] text-ink-2">{g.coverage}% covered</span>
          </div>
          {change !== null && change !== 0 && (
            <p className="pv-meta mt-1.5" data-testid="goal-change">
              {change > 0 ? `Up ${change} points` : `Down ${Math.abs(change)} points`} since you last looked here.
            </p>
          )}
          <p className="mt-3 text-[14px] leading-5 text-ink-2">
            {g.metCount} met, {g.gapCount - g.noEvidenceCount > 0 ? `${g.gapCount - g.noEvidenceCount} in progress, ` : ""}
            {g.noEvidenceCount} with no evidence yet.
          </p>
          <p className="pv-meta mt-2">{g.disclaimer}</p>
        </div>
      )}
    </Section>
  );
}

/* ---------------------------------------------------------------- gaps */

export function GapsList({ state, limit = 3, detail }: { state: TwinState["gaps"]; limit?: number } & Detail) {
  const items = state.data.items.slice(0, limit);
  return (
    <Section id="gaps" title={state.title} action={items.length ? { href: "/app/career#gaps", label: "All gaps" } : undefined} note={noteOf(state, detail)}>
      {state.availability === "unavailable" || (state.availability === "empty" && !items.length) ? (
        <Empty title={state.availability === "unavailable" ? "Gaps are not available here" : "Nothing to measure yet"} body={state.why} tone={state.availability === "unavailable" ? "warning" : "neutral"} />
      ) : !items.length ? (
        <Empty title="No gaps" body={state.why} />
      ) : (
        <ul className="divide-y divide-line">
          {items.map((g) => (
            <li key={g.skill} className="py-3 first:pt-0 last:pb-0">
              <p className="text-[15px] font-[600] text-ink">
                {g.skillName} <span className="pv-meta font-[500]">· {g.importance}</span>
              </p>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                <LevelLadder level={g.level} target={g.target} />
                <span className="pv-meta">
                  {levelWord(g.level)}, target {levelWord(g.target).toLowerCase()}
                </span>
              </p>
              {detail && <p className="pv-meta mt-1">{g.reason}</p>}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/* ---------------------------------------------------------------- proof */

const KIND_WORD: Record<string, string> = { assessment_passed: "assessment passed", project_accepted: "project accepted", simulation_passed: "simulation passed", external_validated: "externally validated" };
const RECENT_MS = 14 * 86_400_000;

export function ProofList({ state, now, limit = 3, detail }: { state: TwinState["proof"]; now: string; limit?: number } & Detail) {
  const p = state.data;
  const items = p.proven.slice(0, limit);
  const t = Date.parse(now);
  return (
    <Section id="proof" title={state.title} action={{ href: "/app/proof", label: "Go to Proof" }} note={noteOf(state, detail)}>
      {state.availability === "unavailable" ? (
        <Empty title="Your proof is not available here" body={state.why} tone="warning" />
      ) : state.availability === "empty" ? (
        <Empty title="No evidence recorded yet" body={state.why} action={{ href: "/app/learn", label: "Start a course" }} />
      ) : (
        <>
          {items.length ? (
            <ul className="divide-y divide-line">
              {items.map((x) => {
                const fresh = Number.isFinite(t) && t - Date.parse(x.at) <= RECENT_MS;
                return (
                  <li key={x.skill} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                    {fresh ? <Stamp /> : <Check aria-hidden className="mt-0.5 size-6 shrink-0 text-accent" strokeWidth={2} />}
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-[600] text-ink">{x.skillName}</span>
                      <span className="pv-meta block">
                        {levelWord(x.level)} · {KIND_WORD[x.kind] ?? x.kind} · {shortDate(x.at)}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty title="Nothing assessed or demonstrated yet" body={state.why} action={{ href: "/app/proof", label: "See what can be proven" }} />
          )}
          {p.claimedOnly.length > 0 && (
            <p className="mt-4 rounded-md bg-surface-2 p-3 text-[14px] leading-5 text-ink-2" data-testid="proof-claims">
              {plural(p.claimedOnly.length, "skill")} {p.claimedOnly.length === 1 ? "is" : "are"} your own claim only ({p.claimedOnly.slice(0, 3).map((c) => c.skillName).join(", ")}). A claim is not proof.
            </p>
          )}
        </>
      )}
    </Section>
  );
}

/* ---------------------------------------------------------------- learning */

export function LearningCard({ state, account, detail }: { state: TwinState["learning"]; account: TwinState["account"] } & Detail) {
  const l = state.data;
  const r = l.resume;
  return (
    <Section id="learning" title={state.title} action={{ href: "/app/learn", label: "My learning" }} note={noteOf(state, detail)}>
      {state.availability === "unavailable" ? (
        <Empty title="Your learning is not available here" body={state.why} action={unavailableAction(account)} tone="warning" />
      ) : !r ? (
        <Empty title={l.completed ? "No course in progress" : "You have not started a course"} body={state.why} action={{ href: "/learn", label: "Find a course" }} />
      ) : (
        <div>
          <p className="text-[17px] font-[650] leading-6 text-ink">{r.title}</p>
          <div className="mt-3 flex items-center gap-3">
            <Meter value={r.lessonsTotal ? r.lessonsPassed / r.lessonsTotal : 0} label={`${r.title} progress`} />
            <span className="tabular shrink-0 text-[13px] font-[600] text-ink-2">
              {r.lessonsPassed} of {r.lessonsTotal}
            </span>
          </div>
          <p className="pv-meta mt-2">
            {r.minutesRemaining ? `About ${r.minutesRemaining} minutes left. ` : ""}
            {r.lastSeenAt ? `Last here ${shortDate(r.lastSeenAt)}.` : ""}
          </p>
          <div className="mt-4">
            <Button size="md" href={r.href} iconRight={<ArrowRight aria-hidden className="size-4" />} className="max-sm:w-full">
              {r.resume ? `Continue: ${r.resume.title}` : "Take the assessment"}
            </Button>
          </div>
          {l.inProgress.length > 1 && (
            <ul className="mt-4 divide-y divide-line border-t border-line">
              {l.inProgress.slice(1, detail ? 6 : 3).map((c) => (
                <li key={c.slug}>
                  <Link href={c.href} className="flex min-h-11 items-center justify-between gap-3 py-2 text-[14px]">
                    <span className="min-w-0 truncate text-ink-2">{c.title}</span>
                    <span className="tabular shrink-0 text-ink-3">
                      {c.lessonsPassed}/{c.lessonsTotal}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Section>
  );
}

/* ---------------------------------------------------------------- deadlines */

export function DeadlineList({ state, limit = 4, detail }: { state: TwinState["deadlines"]; limit?: number } & Detail) {
  const { items, undated } = state.data;
  return (
    <Section id="deadlines" title={state.title} action={{ href: "/app/applications", label: "Applications" }} note={noteOf(state, detail)}>
      {state.availability === "empty" ? (
        <Empty title="No dated deadlines yet" body={state.why} action={{ href: "/app/explore", label: "Explore opportunities" }} />
      ) : (
        <>
          {items.length > 0 && (
            <ul className="-my-1">
              {items.slice(0, detail ? 50 : limit).map((d) => (
                <li key={`${d.source}-${d.id}`} className={cn("relative py-1", urgencyOf(d.daysLeft) === "now" && "pv-rule pl-3")} data-urgency={urgencyOf(d.daysLeft)}>
                  <Link href={d.href} className="flex min-h-11 items-center justify-between gap-3 rounded-sm py-1.5 hover:bg-surface-2">
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-[600] text-ink">{d.title}</span>
                      <span className="pv-meta block">
                        {d.stage} · {shortDate(d.deadline)}
                      </span>
                    </span>
                    <UrgencyChip days={d.daysLeft} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {undated > 0 && (
            <p className={cn("pv-meta", items.length > 0 && "mt-3 border-t border-line pt-3")} data-testid="deadlines-undated">
              {plural(undated, "saved or started opportunity")} {undated === 1 ? "does" : "do"} not state a closing date, so {undated === 1 ? "it is" : "they are"} not on this timeline. Check the official page.
            </p>
          )}
        </>
      )}
    </Section>
  );
}

/* ---------------------------------------------------------------- applications */

const STATUS_WORD = { saved: "Saved", "in-progress": "In progress", submitted: "Submitted", decision: "Decision" } as const;

export function ApplicationsList({ state, limit = 3, detail }: { state: TwinState["applications"]; limit?: number } & Detail) {
  const { items, counts } = state.data;
  return (
    <Section id="applications" title={state.title} action={{ href: "/app/applications", label: "All applications" }} note={noteOf(state, detail)}>
      {state.availability === "empty" ? (
        <Empty title="No application started" body={state.why} action={{ href: "/app/explore", label: "Find something to apply for" }} />
      ) : (
        <>
          <p className="pv-meta mb-3">
            {plural(counts.inProgress, "in progress")} · {counts.submitted} submitted{counts.decided ? ` · ${counts.decided} decided` : ""}
          </p>
          <ul className="divide-y divide-line">
            {items.slice(0, detail ? 50 : limit).map((a) => (
              <li key={a.id} className="py-3 first:pt-0 last:pb-0">
                <Link href={a.href} className="block">
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-[600] text-ink">{a.title}</span>
                      <span className="pv-meta block">
                        {a.kindLabel} · {STATUS_WORD[a.status]}
                      </span>
                    </span>
                    {(a.status === "in-progress" || a.status === "saved") && <UrgencyChip days={a.daysLeft} />}
                  </span>
                  {a.requirementsTotal === null ? (
                    <span className="pv-meta mt-2 block">Requirements are not recorded for this one, so readiness is unknown. Check the official page.</span>
                  ) : (
                    <span className="mt-2 flex items-center gap-3">
                      <Meter value={a.requirementsTotal ? (a.requirementsDone ?? 0) / a.requirementsTotal : 0} label={`${a.title} requirements ready`} />
                      <span className="tabular shrink-0 text-[13px] font-[600] text-ink-2">
                        {a.requirementsDone} of {a.requirementsTotal} ready
                      </span>
                    </span>
                  )}
                  {a.nextStep && (a.status === "in-progress" || a.status === "saved") && <span className="pv-meta mt-1 block">Next: {a.nextStep}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}

/* ---------------------------------------------------------------- opportunity fits */

export function FitsList({ state, limit = 3, detail }: { state: TwinState["fits"]; limit?: number } & Detail) {
  const { fits, total } = state.data;
  const calm = useCalmMotion();
  return (
    <Section id="fits" title={state.title} action={{ href: "/app/explore", label: total > limit ? `See all ${total}` : "Explore" }} note={noteOf(state, detail)} surface="bare">
      {state.availability === "unavailable" ? (
        <p className="rounded-xl bg-surface p-5 text-[15px] leading-[21px] text-ink-3 shadow-1">{state.why}</p>
      ) : !fits.length ? (
        <p className="rounded-xl bg-surface p-5 text-[15px] leading-[21px] text-ink-3 shadow-1">{state.why}</p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl bg-surface shadow-1" data-testid="fits-list">
          {fits.slice(0, detail ? 5 : limit).map((f) => (
            <li key={f.id}>
              <Link href={f.href} className="group flex items-center gap-4 px-5 py-4 transition-colors duration-150 hover:bg-surface-2 active:bg-surface-3">
                <span className="min-w-0 flex-1">
                  <motion.span layoutId={calm || !f.slug ? undefined : `opp-title-${f.slug}`} className="block text-[16px] font-[600] leading-[21px] tracking-[-0.01em] text-ink">
                    {f.title}
                  </motion.span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <UrgencyChip days={f.daysLeft} />
                    {f.why[0] && <span className="pv-meta">{f.why[0]}</span>}
                  </span>
                </span>
                <span className={cn("shrink-0 text-right text-[13px] font-[650]", f.strong ? "text-accent-soft-ink" : "text-ink-3")}>{f.label}</span>
                <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-3 transition-transform duration-200 group-hover:translate-x-0.5" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/* ---------------------------------------------------------------- what changed, Today, unknowns */

export function ChangesList({ state, detail }: { state: TwinState["changes"] } & Detail) {
  const { items, windowDays } = state.data;
  // Says nothing when nothing changed: on Home the section is simply absent; on the Twin page it states the fact once.
  if (!items.length && !detail) return null;
  return (
    <Section id="changes" title={state.title} note={noteOf(state, detail)}>
      {!items.length ? (
        <p className="text-[15px] text-ink-3">{state.why}</p>
      ) : (
        <ul className="divide-y divide-line" data-testid="changes-list">
          {items.map((c) => (
            <li key={c.id} className="py-2.5 first:pt-0 last:pb-0">
              <Link href={c.href ?? "/app"} className="block">
                <span className="block text-[14px] leading-5 text-ink">{c.text}</span>
                <span className="pv-meta block">{shortDate(c.at)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {items.length > 0 && detail && <p className="pv-meta mt-3">Looking back {plural(windowDays, "day")}.</p>}
    </Section>
  );
}

export function TodayTeaser({ state, detail }: { state: TwinState["todayEdition"] } & Detail) {
  const t = state.data.teaser;
  return (
    <Section id="today" title={state.title} action={{ href: "/app/today", label: "Open Today" }} note={noteOf(state, detail)}>
      {!t ? (
        <Empty title="Today is not available just now" body={state.why} tone="warning" />
      ) : t.noNews ? (
        <p className="text-[15px] leading-[21px] text-ink-2" data-testid="today-teaser">
          No news today: nothing newly checked, changed or closing soon. {t.counts.open} {t.counts.open === 1 ? "opportunity is" : "opportunities are"} open.
        </p>
      ) : (
        <p className="text-[15px] leading-[21px] text-ink-2" data-testid="today-teaser">
          {plural(t.counts.closingSoon, "opportunity")} closing within two weeks, {t.counts.newlyVerified} newly checked, {t.counts.changed} with a recorded change.
        </p>
      )}
    </Section>
  );
}

export function UnknownsList({ state, detail }: { state: TwinState["unknowns"] } & Detail) {
  const items = state.data.items;
  if (!items.length && !detail) return null;
  return (
    <Section id="unknowns" title={state.title} note={noteOf(state, detail)}>
      {!items.length ? (
        <p className="text-[15px] text-ink-3">{state.why}</p>
      ) : (
        <ul className="divide-y divide-line" data-testid="unknowns-list">
          {items.map((u) => (
            <li key={u.id} className="py-2.5 first:pt-0 last:pb-0 text-[14px] leading-5 text-ink-2">
              {u.href ? (
                <Link href={u.href} className="hover:underline">
                  {u.text}
                </Link>
              ) : (
                u.text
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
