"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Check } from "lucide-react";
import { AuthPage } from "@/components/auth/AuthPage";
import { CountryChip, CountrySheet } from "@/components/auth/Country";
import { profileStrength } from "@/components/home/derive";
import { firstName } from "@/components/auth/validation";
import type { Scale } from "@/components/cgpa/cgpa";
import { Button } from "@/components/ui/Button";
import { countryName } from "@/data";
import { onboardingPlan, type PlanStep } from "@/data/matrix";

const planFor = (country: string, level: Level): OnbStep[] => withCourse(onboardingPlan(country, level), level);
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { persistConfirmedCountry } from "@/lib/profile-country";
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

type OnboardingIntent = "today" | "opportunities" | "applications" | "learning" | "career";
const INTENT_KEY = "pv_onboarding_intent";
const INTENTS: Array<{ id: OnboardingIntent; title: string; detail: string }> = [
  { id: "opportunities", title: "Find the right opportunities", detail: "Rank scholarships and programmes around my real profile." },
  { id: "applications", title: "Build stronger applications", detail: "Organise deadlines, documents, drafts and application progress." },
  { id: "learning", title: "Learn and practise", detail: "Build useful skills through lessons, practice and assessments." },
  { id: "career", title: "Plan my career", detail: "Connect my skills and goals to realistic roles and next steps." },
  { id: "today", title: "Tell me what matters today", detail: "Give me one focused place to see the highest-leverage next action." },
];
const isIntent = (v: unknown): v is OnboardingIntent => typeof v === "string" && INTENTS.some((x) => x.id === v);
const intentHref = (intent: OnboardingIntent | null) => intent === "opportunities" ? "/app/explore" : intent === "applications" ? "/app/applications" : intent === "learning" ? "/app/learn" : intent === "career" ? "/app/career" : "/app";
const intentCta = (intent: OnboardingIntent | null) => intent === "opportunities" ? "See my opportunities" : intent === "applications" ? "Open my applications" : intent === "learning" ? "Start learning" : intent === "career" ? "Open my career plan" : "See what matters today";

function patchProfile(p: Partial<Profile>) {
  setState((s) => ({ ...s, profile: { ...s.profile, ...p } }));
}

/** Country-driven requirements plus an explicit first-job intent, one decision per screen. */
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
  const [intent, setIntent] = useState<OnboardingIntent | null>(() => {
    if (typeof window === "undefined") return null;
    const saved = window.localStorage.getItem(INTENT_KEY);
    return isIntent(saved) ? saved : null;
  });
  const [countrySheet, setCountrySheet] = useState(false);
  const [countrySaving, setCountrySaving] = useState(false);
  const [countryError, setCountryError] = useState<string | null>(null);
  const [screen, setScreen] = useState<"country" | "intent" | "plan" | "done" | number>(() => {
    if (getState().profile.countryConfirmed !== true) return "country";
    const st = getState().profile.onboardingStep;
    if (st > 0 && st < plan.length) return st;
    if (typeof window !== "undefined" && isIntent(window.localStorage.getItem(INTENT_KEY))) return "plan";
    return "intent";
  });

  useEffect(() => {
    if (!user) router.replace("/login?next=/onboarding");
  }, [user, router]);

  // Existing onboarded members are redirected only if they explicitly enter onboarding
  // after confirming; the app shell itself preserves their access and shows a notice.
  useEffect(() => {
    if (user && profile.onboarded && profile.countryConfirmed === true && screen === "country") {
      router.replace("/app");
    }
  }, [user, profile.countryConfirmed, profile.onboarded, screen, router]);

  // Derive the required country screen from profile state rather than synchronously
  // setting React state inside an effect when remote profile data hydrates.
  const activeScreen = profile.countryConfirmed !== true
    ? "country"
    : screen === "country"
      ? (profile.onboarded ? "done" : intent ? "plan" : "intent")
      : screen;

  useEffect(() => {
    if (!user || intent) return;
    fetch("/api/profile/intent", { cache: "no-store" }).then(async (r) => r.ok ? r.json() : null).then((data) => {
      if (!isIntent(data?.intent)) return;
      setIntent(data.intent);
      window.localStorage.setItem(INTENT_KEY, data.intent);
      setScreen((current) => current === "intent" ? "plan" : current);
    }).catch(() => undefined);
  }, [user, intent]);

  const hasDoc = (t: string) => vault.some((d) => d.type === t);

  const go = (next: "country" | "intent" | "plan" | "done" | number) => {
    setScreen(next);
    if (typeof next === "number") patchProfile({ onboardingStep: next });
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
  };
  const confirmCountry = async (code: string, source: "ip" | "manual") => {
    if (countrySaving) return;
    setCountryError(null);
    setCountrySaving(true);
    try {
      await persistConfirmedCountry(code);
      patchProfile({ country: code, countrySource: source, countryConfirmed: true });
      haptic("success");
      if (profile.onboarded) router.replace("/app");
      else setScreen(intent ? "plan" : "intent");
    } catch {
      setCountryError("We couldn’t save your country. Check your connection and try again.");
      haptic("error");
    } finally {
      setCountrySaving(false);
    }
  };

  const chooseIntent = (next: OnboardingIntent) => {
    setIntent(next);
    window.localStorage.setItem(INTENT_KEY, next);
    track("onboarding_intent", { intent: next });
    void fetch("/api/profile/intent", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ intent: next }) }).catch(() => undefined);
    go("plan");
  };
  const advance = (i: number) => go(i + 1 >= plan.length ? "done" : i + 1);
  const skip = (i: number) => {
    const id = plan[i]?.id;
    if (id) setState((s) => ({ ...s, profile: { ...s.profile, skipped: s.profile.skipped.includes(id) ? s.profile.skipped : [...s.profile.skipped, id] } }));
    advance(i);
  };
  const finish = (href = intentHref(intent)) => {
    patchProfile({ onboarded: true });
    track("onboarding_done", { intent: intent ?? "unknown" });
    haptic("success");
    router.push(href);
  };
  const saveExam = (id: string, v: Profile["exams"][string]) =>
    setState((s) => ({ ...s, profile: { ...s.profile, exams: { ...s.profile.exams, [id]: { ...s.profile.exams[id], ...v } }, skipped: s.profile.skipped.filter((x) => x !== id) } }));

  if (!user) return null;

  if (activeScreen === "country") return (
    <AuthPage
      back={false}
      title="Confirm your country"
      subtitle="We use this to set your phone code and prioritize relevant opportunities. Your country is not your nationality, and each opportunity’s official eligibility rules still apply."
    >
      <div className="flex flex-col gap-3">
        <CountryChip
          status={profile.country ? "ready" : "failed"}
          code={profile.country}
          source={profile.countrySource}
          confirmed={profile.countryConfirmed === true}
          onChange={() => setCountrySheet(true)}
          onConfirm={() => void confirmCountry(profile.country, profile.countrySource)}
        />
        {countrySaving && <p role="status" className="text-[13px] text-ink-3">Saving your confirmed country…</p>}
        {countryError && <p role="alert" className="text-[13px] leading-[18px] text-danger">{countryError}</p>}
        <p className="text-[13px] leading-[18px] text-ink-3">You can change this later. We never store your IP address as your country.</p>
      </div>
      <CountrySheet
        open={countrySheet}
        onClose={() => setCountrySheet(false)}
        value={profile.country}
        failed={!profile.country}
        onPick={(c) => void confirmCountry(c.code, "manual")}
      />
    </AuthPage>
  );

  if (activeScreen === "intent") return (
    <AuthPage back={false} title="What do you want Providia to help you do first?" subtitle="Choose the outcome that matters most right now. This changes where Providia takes you after setup; it does not lock you into one part of the product.">
      <div className="grid gap-3">
        {INTENTS.map((x) => (
          <button key={x.id} type="button" onClick={() => chooseIntent(x.id)} className="min-h-[76px] rounded-lg bg-surface px-4 py-3 text-left shadow-1 transition hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
            <span className="block text-[16px] font-semibold text-ink">{x.title}</span>
            <span className="mt-1 block text-[14px] leading-5 text-ink-3">{x.detail}</span>
          </button>
        ))}
      </div>
    </AuthPage>
  );

  if (activeScreen === "plan")
    return (
      <AuthPage
        back={false}
        title="Let’s build your profile"
        subtitle={`For ${LEVEL_PLURAL[level]} in ${cName}, scholarships usually ask for these. We’ll go one at a time.`}
        footer={
          <>
            <p className="text-center text-[13px] text-ink-3">About 3 minutes. Skip anything and finish later.</p>
            <Button block onClick={() => go(0)} data-testid="onboarding-start">Start</Button>
            <Button variant="text" size="md" block onClick={() => finish()}>You can finish this later</Button>
          </>
        }
      >
        <ol className="overflow-hidden rounded-lg bg-surface shadow-1 [&>li+li]:hairline-t md:shadow-[inset_0_0_0_1px_var(--pv-line)]">
          {plan.map((s, i) => {
            const done = stepDone(s, profile, hasDoc);
            return (
              <li key={s.id} className="flex min-h-[60px] items-center gap-3.5 px-4 py-2.5">
                <span aria-hidden className={cn("grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold", done ? "bg-accent text-accent-ink" : "bg-accent-soft text-accent-soft-ink")}>{done ? <Check className="size-4" strokeWidth={2.6} /> : i + 1}</span>
                <span className="flex-1 text-[16px] font-semibold text-ink">{s.title}{done && <span className="sr-only"> (done)</span>}</span>
                <span className="text-[14px] text-ink-3">{s.estimate}</span>
              </li>
            );
          })}
        </ol>
        {plan.some((s) => s.verify) && <p className="text-[13px] leading-[18px] text-ink-3">Requirements differ between scholarships. We’ll point you to each official page to check.</p>}
      </AuthPage>
    );

  if (activeScreen === "done") return <Done plan={plan} profile={profile} vault={vault} hasDoc={hasDoc} name={firstName(user.fullName)} intent={intent} onJump={(i) => go(i)} onFinish={finish} />;

  const i = Math.min(activeScreen, plan.length - 1);
  const step = plan[i]!;
  const frame: Frame = {
    back: () => go(i === 0 ? "plan" : i - 1),
    progress: (i + 1) / (plan.length + 1),
    later: <button type="button" onClick={() => skip(i)} className="h-11 rounded-full px-3 text-[15px] font-semibold text-ink-3 hover:bg-surface-2 hover:text-ink" data-testid="step-later">Later</button>,
  };

  switch (step.kind) {
    case "level":
      return <LevelStep key={step.id} frame={frame} value={profile.level} country={cName} countryCode={country} onSave={(l) => { patchProfile({ level: l }); const nextPlan = planFor(country, l); go(nextPlan.length > 1 ? 1 : "done"); }} />;
    case "course":
      return <CourseStep key={step.id} frame={frame} question={step.question} help={step.help} level={level} initial={profile} onSave={(v) => { patchProfile(v); advance(i); }} />;
    case "score":
      return <ScoreStep key={step.id} frame={frame} step={step as PlanStep} initial={profile.exams[step.id]} onSave={(v) => (saveExam(step.id, v), advance(i))} />;
    case "percent":
      return <PercentStep key={step.id} frame={frame} step={step as PlanStep} initial={profile.exams[step.id]?.score} onSave={(v) => (saveExam(step.id, { score: v }), advance(i))} />;
    case "class":
      return <ClassStep key={step.id} frame={frame} step={step as PlanStep} initial={profile.exams[step.id]?.score} onSave={(v) => (saveExam(step.id, { score: v }), advance(i))} />;
    case "cgpa":
      return <CgpaStep key={step.id} frame={frame} step={step as PlanStep} initial={profile.cgpa} defaultScale={(country === "NG" || country === "GH" ? 5 : 4) as Scale} onSave={(v) => { patchProfile({ cgpa: v }); advance(i); }} />;
    case "grades":
      return <GradesStep key={step.id} frame={frame} step={step as PlanStep} countryName={cName} onFinishLater={() => finish()} onSave={(grades) => { saveExam(step.id, { grades: grades.map(({ subject, grade }) => ({ subject: subject.trim(), grade })) }); haptic("success"); advance(i); }} />;
    case "upload-optional":
      return <UploadStep key={step.id} frame={frame} step={step as PlanStep} onNext={() => advance(i)} />;
    default:
      return null;
  }
}

function StrengthRing({ value }: { value: number }) {
  const calm = useCalmMotion();
  const size = 132;
  const stroke = 11;
  const r = (size - stroke) / 2;
  return (
    <div className="relative" role="img" aria-label={`Profile strength ${value}%`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--pv-surface-3)" strokeWidth={stroke} />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--pv-accent)" strokeWidth={stroke} strokeLinecap="round" initial={{ pathLength: calm ? value / 100 : 0 }} animate={{ pathLength: value / 100 }} transition={{ duration: calm ? 0 : 0.9, ease: [0.3, 0, 0, 1] }} />
      </svg>
      <div aria-hidden className="absolute inset-0 flex flex-col items-center justify-center"><span className="tabular text-[34px] font-[720] leading-none tracking-[-0.03em] text-ink">{value}%</span><span className="mt-1 text-[11px] font-medium text-ink-3">profile</span></div>
    </div>
  );
}

function Done({ plan, profile, vault, hasDoc, name, intent, onJump, onFinish }: { plan: OnbStep[]; profile: Profile; vault: State["vault"]; hasDoc: (t: string) => boolean; name: string; intent: OnboardingIntent | null; onJump: (i: number) => void; onFinish: (href?: string) => void }) {
  const items = [...plan.map((s, i) => ({ key: s.id, label: s.title, done: stepDone(s, profile, hasDoc), onAdd: () => onJump(i) })), { key: "letter", label: "Recommendation letter", done: false, onAdd: () => onFinish("/app/applications") }];
  const doneN = items.filter((x) => x.done).length;
  const pct = Math.min(100, Math.round(profileStrength(profile, vault).pct));
  const left = items.length - doneN;
  const matches = matchCount(profile);
  const destination = intentHref(intent);
  return (
    <AuthPage back={false} footer={<><Button block onClick={() => onFinish(destination)} data-testid="see-matches">{intentCta(intent)}</Button><Button variant="text" size="md" block onClick={() => onFinish(destination)}>You can finish this later</Button></>}>
      <div className="flex flex-col items-center gap-4 pt-2 text-center">
        <StrengthRing value={pct} />
        <div className="space-y-2.5">
          <h1 className="text-[28px] font-[720] leading-[33px] tracking-[-0.03em] text-ink">Nice work{name ? `, ${name}` : ""}</h1>
          <p className="text-base leading-[23px] text-ink-3">You already match <b className="tabular text-ink">{matches}</b> {matches === 1 ? "scholarship" : "scholarships"}. {left ? `${left === 1 ? "One more thing" : `${left === 2 ? "Two" : left} more things`} will unlock more.` : "Your profile is complete."}</p>
        </div>
      </div>
      <ul className="overflow-hidden rounded-lg bg-surface shadow-1 [&>li+li]:hairline-t md:shadow-[inset_0_0_0_1px_var(--pv-line)]">
        {items.map((x) => <li key={x.key} className="flex min-h-[52px] items-center gap-3 px-4 py-2"><span aria-hidden className={cn("grid size-6 place-items-center rounded-full", x.done ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink-3")}>{x.done ? <Check className="size-3.5" strokeWidth={3} /> : <span className="size-1.5 rounded-full bg-current" />}</span><span className={cn("flex-1 text-[15px]", x.done ? "text-ink-3" : "font-semibold text-ink")}>{x.label}<span className="sr-only">{x.done ? " (done)" : " (to do)"}</span></span>{!x.done && <button type="button" onClick={x.onAdd} className="h-11 rounded-full px-3 text-[14px] font-semibold text-accent-soft-ink hover:bg-accent-soft" aria-label={`Add ${x.label}`}>Add</button>}</li>)}
      </ul>
    </AuthPage>
  );
}
