"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Check } from "lucide-react";
import { AuthPage } from "@/components/auth/AuthPage";
import { profileStrength } from "@/components/home/derive";
import { firstName } from "@/components/auth/validation";
import type { Scale } from "@/components/cgpa/cgpa";
import { Button } from "@/components/ui/Button";
import { countryName } from "@/data";
import { onboardingPlan, type PlanStep } from "@/data/matrix";

const planFor = (country: string, level: Level): OnbStep[] => withCourse(onboardingPlan(country, level), level);
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { useCalmMotion } from "@/lib/motion";
import { getState, setState, useStore, type Level, type Profile, type State } from "@/lib/store";
import { GradesStep, UploadStep, type Frame } from "./Documents";
import { matchCount, stepDone, withCourse, type OnbStep } from "./helpers";
import { CgpaStep, ClassStep, CourseStep, LevelStep, PercentStep, ScoreStep } from "./Steps";
import { track } from "@/lib/analytics";

const selUser = (s: State) => s.user;
const selProfile = (s: State) => s.profile;
const selVault = (s: State) => s.vault;

const LEVEL_PLURAL: Record<Level, string> = { secondary: "secondary students", undergraduate: "undergraduates", postgraduate: "postgraduates" };

function patchProfile(p: Partial<Profile>) {
  setState((s) => ({ ...s, profile: { ...s.profile, ...p } }));
}

/** 5.1–5.9 — country-driven plan from the Requirements Matrix, one question per screen. */
export function Onboarding() {
  const router = useRouter();
  const user = useStore(selUser);
  const profile = useStore(selProfile);
  const vault = useStore(selVault);
  const calm = useCalmMotion();
  const country = profile.country || "";
  const cName = country ? countryName(country) : "your country";
  const level: Level = profile.level || "undergraduate";
  const plan = useMemo(() => planFor(country, level), [country, level]);
  const [screen, setScreen] = useState<"plan" | "done" | number>(() => {
    const st = getState().profile.onboardingStep;
    return st > 0 && st < plan.length ? st : "plan";
  });

  useEffect(() => {
    if (!user) router.replace("/login?next=/onboarding");
  }, [user, router]);

  const hasDoc = (t: string) => vault.some((d) => d.type === t);

  const go = (next: "plan" | "done" | number) => {
    setScreen(next);
    if (typeof next === "number") patchProfile({ onboardingStep: next });
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
  };
  const advance = (i: number) => go(i + 1 >= plan.length ? "done" : i + 1);
  const skip = (i: number) => {
    const id = plan[i]?.id;
    if (id) setState((s) => ({ ...s, profile: { ...s.profile, skipped: s.profile.skipped.includes(id) ? s.profile.skipped : [...s.profile.skipped, id] } }));
    advance(i);
  };
  const finish = (href = "/app") => {
    patchProfile({ onboarded: true });
    track("onboarding_done");
    haptic("success");
    router.push(href);
  };
  const saveExam = (id: string, v: Profile["exams"][string]) =>
    setState((s) => ({ ...s, profile: { ...s.profile, exams: { ...s.profile.exams, [id]: { ...s.profile.exams[id], ...v } }, skipped: s.profile.skipped.filter((x) => x !== id) } }));

  if (!user) return null;

  /* ---------- 5.1 plan ---------- */
  if (screen === "plan")
    return (
      <AuthPage
        back={false}
        title="Let’s build your profile"
        subtitle={`For ${LEVEL_PLURAL[level]} in ${cName}, scholarships usually ask for these. We’ll go one at a time.`}
        footer={
          <>
            <p className="text-center text-[13px] text-ink-3">About 3 minutes. Skip anything and finish later.</p>
            <Button block onClick={() => go(0)} data-testid="onboarding-start">
              Start
            </Button>
            <Button variant="text" size="md" block onClick={() => finish()}>
              You can finish this later
            </Button>
          </>
        }
      >
        <ol className="overflow-hidden rounded-lg bg-surface shadow-1 [&>li+li]:hairline-t md:shadow-[inset_0_0_0_1px_var(--pv-line)]">
          {plan.map((s, i) => {
            const done = stepDone(s, profile, hasDoc);
            return (
              <li key={s.id} className="flex min-h-[60px] items-center gap-3.5 px-4 py-2.5">
                <span aria-hidden className={cn("grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold", done ? "bg-accent text-accent-ink" : "bg-accent-soft text-accent-soft-ink")}>
                  {done ? <Check className="size-4" strokeWidth={2.6} /> : i + 1}
                </span>
                <span className="flex-1 text-[16px] font-semibold text-ink">
                  {s.title}
                  {done && <span className="sr-only"> (done)</span>}
                </span>
                <span className="text-[14px] text-ink-3">{s.estimate}</span>
              </li>
            );
          })}
        </ol>
        {plan.some((s) => s.verify) && <p className="text-[13px] leading-[18px] text-ink-3">Requirements differ between scholarships. We’ll point you to each official page to check.</p>}
      </AuthPage>
    );

  /* ---------- 5.9 done ---------- */
  if (screen === "done") return <Done plan={plan} profile={profile} vault={vault} hasDoc={hasDoc} name={firstName(user.fullName)} onJump={(i) => go(i)} onFinish={finish} />;

  /* ---------- one question per screen ---------- */
  const i = Math.min(screen, plan.length - 1);
  const step = plan[i]!;
  const frame: Frame = {
    back: () => go(i === 0 ? "plan" : i - 1),
    progress: (i + 1) / (plan.length + 1),
    later: (
      <button type="button" onClick={() => skip(i)} className="h-11 rounded-full px-3 text-[15px] font-semibold text-ink-3 hover:bg-surface-2 hover:text-ink" data-testid="step-later">
        Later
      </button>
    ),
  };

  switch (step.kind) {
    case "level":
      return (
        <LevelStep
          key={step.id}
          frame={frame}
          value={profile.level}
          country={cName}
          countryCode={country}
          onSave={(l) => {
            patchProfile({ level: l });
            // The plan depends on the level; the level question is always first.
            const nextPlan = planFor(country, l);
            go(nextPlan.length > 1 ? 1 : "done");
          }}
        />
      );
    case "course":
      return (
        <CourseStep
          key={step.id}
          frame={frame}
          question={step.question}
          help={step.help}
          level={level}
          initial={profile}
          onSave={(v) => {
            patchProfile(v);
            advance(i);
          }}
        />
      );
    case "score":
      return <ScoreStep key={step.id} frame={frame} step={step as PlanStep} initial={profile.exams[step.id]} onSave={(v) => (saveExam(step.id, v), advance(i))} />;
    case "percent":
      return <PercentStep key={step.id} frame={frame} step={step as PlanStep} initial={profile.exams[step.id]?.score} onSave={(v) => (saveExam(step.id, { score: v }), advance(i))} />;
    case "class":
      return <ClassStep key={step.id} frame={frame} step={step as PlanStep} initial={profile.exams[step.id]?.score} onSave={(v) => (saveExam(step.id, { score: v }), advance(i))} />;
    case "cgpa":
      return (
        <CgpaStep
          key={step.id}
          frame={frame}
          step={step as PlanStep}
          initial={profile.cgpa}
          defaultScale={(country === "NG" || country === "GH" ? 5 : 4) as Scale}
          onSave={(v) => {
            patchProfile({ cgpa: v });
            advance(i);
          }}
        />
      );
    case "grades":
      return (
        <GradesStep
          key={step.id}
          frame={frame}
          step={step as PlanStep}
          countryName={cName}
          onFinishLater={() => finish()}
          onSave={(grades) => {
            saveExam(step.id, { grades: grades.map(({ subject, grade }) => ({ subject: subject.trim(), grade })) });
            haptic("success");
            advance(i);
          }}
        />
      );
    case "upload-optional":
      return <UploadStep key={step.id} frame={frame} step={step as PlanStep} onNext={() => advance(i)} />;
    default:
      return null;
  }
}

/* ---------- 5.9 ---------- */

function StrengthRing({ value }: { value: number }) {
  const calm = useCalmMotion();
  const size = 132;
  const stroke = 11;
  const r = (size - stroke) / 2;
  return (
    <div className="relative" role="img" aria-label={`Profile strength ${value}%`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--pv-surface-3)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--pv-accent)"
          strokeWidth={stroke}
          strokeLinecap="round"
          initial={{ pathLength: calm ? value / 100 : 0 }}
          animate={{ pathLength: value / 100 }}
          transition={{ duration: calm ? 0 : 0.9, ease: [0.3, 0, 0, 1] }}
        />
      </svg>
      <div aria-hidden className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="tabular text-[34px] font-[720] leading-none tracking-[-0.03em] text-ink">{value}%</span>
        <span className="mt-1 text-[11px] font-medium text-ink-3">profile</span>
      </div>
    </div>
  );
}

function Done({ plan, profile, vault, hasDoc, name, onJump, onFinish }: { plan: OnbStep[]; profile: Profile; vault: State["vault"]; hasDoc: (t: string) => boolean; name: string; onJump: (i: number) => void; onFinish: (href?: string) => void }) {
  const items = [...plan.map((s, i) => ({ key: s.id, label: s.title, done: stepDone(s, profile, hasDoc), onAdd: () => onJump(i) })), { key: "letter", label: "Recommendation letter", done: false, onAdd: () => onFinish("/app/applications") }];
  const doneN = items.filter((x) => x.done).length;
  // Same weighted score as the Home ring, so the number doesn't change between screens.
  const pct = Math.min(100, Math.round(profileStrength(profile, vault).pct));
  const left = items.length - doneN;
  const matches = matchCount(profile);
  return (
    <AuthPage
      back={false}
      footer={
        <>
          <Button block onClick={() => onFinish("/app")} data-testid="see-matches">
            See my matches
          </Button>
          <Button variant="text" size="md" block onClick={() => onFinish("/app")}>
            You can finish this later
          </Button>
        </>
      }
    >
      <div className="flex flex-col items-center gap-4 pt-2 text-center">
        <StrengthRing value={pct} />
        <div className="space-y-2.5">
          <h1 className="text-[28px] font-[720] leading-[33px] tracking-[-0.03em] text-ink">Nice work{name ? `, ${name}` : ""}</h1>
          <p className="text-base leading-[23px] text-ink-3">
            You already match <b className="tabular text-ink">{matches}</b> {matches === 1 ? "scholarship" : "scholarships"}.{" "}
            {left ? `${left === 1 ? "One more thing" : `${left === 2 ? "Two" : left} more things`} will unlock more.` : "Your profile is complete."}
          </p>
        </div>
      </div>
      <ul className="overflow-hidden rounded-lg bg-surface shadow-1 [&>li+li]:hairline-t md:shadow-[inset_0_0_0_1px_var(--pv-line)]">
        {items.map((x) => (
          <li key={x.key} className="flex min-h-[52px] items-center gap-3 px-4 py-2">
            <span aria-hidden className={cn("grid size-6 place-items-center rounded-full", x.done ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink-3")}>
              {x.done ? <Check className="size-3.5" strokeWidth={3} /> : <span className="size-1.5 rounded-full bg-current" />}
            </span>
            <span className={cn("flex-1 text-[15px]", x.done ? "text-ink-3" : "font-semibold text-ink")}>
              {x.label}
              <span className="sr-only">{x.done ? " (done)" : " (to do)"}</span>
            </span>
            {!x.done && (
              <button type="button" onClick={x.onAdd} className="h-11 rounded-full px-3 text-[14px] font-semibold text-accent-soft-ink hover:bg-accent-soft" aria-label={`Add ${x.label}`}>
                Add
              </button>
            )}
          </li>
        ))}
      </ul>
    </AuthPage>
  );
}
