"use client";
import { useId, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Calculator, Check, ChevronRight, HelpCircle } from "lucide-react";
import { AuthPage } from "@/components/auth/AuthPage";
import { CgpaCalculator } from "@/components/cgpa/CgpaCalculator";
import { classOf, type Scale } from "@/components/cgpa/cgpa";
import { Button } from "@/components/ui/Button";
import { COUNTRY_NAMES, countryName } from "@/data";
import { SelectField } from "@/components/ui/Field";
import { Segmented } from "@/components/ui/Segmented";
import { Sheet } from "@/components/ui/Sheet";
import type { PlanStep } from "@/data/matrix";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { useCalmMotion } from "@/lib/motion";
import type { Level, Profile } from "@/lib/store";
import { PrivacyFootnote, type Frame } from "./Documents";

/* ---------- global nationality and residence ---------- */

export function LocationStep({ nationality, residence, onSave, onSkip, onBack }: {
  nationality: string;
  residence: string;
  onSave: (nationality: string, residence: string) => void;
  onSkip: () => void;
  onBack: () => void;
}) {
  const [nationalityValue, setNationalityValue] = useState(nationality);
  const [residenceValue, setResidenceValue] = useState(residence);
  const countries = Object.keys(COUNTRY_NAMES).filter((code) => code.length === 2 && code !== "XX").sort((a, b) => countryName(a).localeCompare(countryName(b)));
  return (
    <AuthPage
      back={onBack}
      progress={0.06}
      topRight={<button type="button" onClick={onSkip} data-testid="step-later" className="h-11 rounded-full px-3 text-[15px] font-semibold text-ink-3 hover:bg-surface-2 hover:text-ink">Later</button>}
      title="Where are you from, and where do you live?"
      subtitle="Scholarship rules can depend on your nationality, your current residence, or both. Providia keeps these separate instead of guessing."
      footer={
        <Button block disabled={!nationalityValue} onClick={() => onSave(nationalityValue, residenceValue)} data-testid="step-continue">Continue</Button>
      }
    >
      <SelectField label="Nationality / citizenship" value={nationalityValue} onChange={(e) => setNationalityValue(e.target.value)}>
        <option value="">Choose your nationality</option>
        {countries.map((code) => <option key={code} value={code}>{countryName(code)}</option>)}
      </SelectField>
      <SelectField label="Country of residence" value={residenceValue} onChange={(e) => setResidenceValue(e.target.value)}>
        <option value="">Choose where you currently live</option>
        {countries.map((code) => <option key={code} value={code}>{countryName(code)}</option>)}
      </SelectField>
      <p className="text-[13px] leading-5 text-ink-3">You can change either answer later in your profile. Your residence is also used for local opportunities and currency; nationality is used for citizenship-based eligibility.</p>
    </AuthPage>
  );
}

/* ---------- 5.2 level ---------- */

export function LevelStep({ frame, value, country, countryCode, onSave }: { frame: Frame; value: Level | ""; country: string; countryCode: string; onSave: (l: Level) => void }) {
  const [v, setV] = useState<Level | "">(value);
  const ng = countryCode === "NG";
  const options: Array<{ value: Level; label: string; sub: string }> = [
    { value: "secondary", label: "Finished secondary school", sub: ng ? "WAEC / NECO, JAMB" : "School-leaving exams" },
    { value: "undergraduate", label: "Undergraduate", sub: ng ? "In university or polytechnic" : "At university or college" },
    { value: "postgraduate", label: "Postgraduate", sub: "Master’s or PhD" },
  ];
  return (
    <AuthPage
      back={frame.back}
      progress={frame.progress}
      topRight={frame.later}
      title="Where are you in your studies?"
      subtitle={`We’ll only ask about documents that matter for your level in ${country}.`}
      footer={
        <Button block disabled={!v} onClick={() => v && onSave(v)} data-testid="step-continue">
          Continue
        </Button>
      }
    >
      <div role="radiogroup" aria-label="Where are you in your studies?" className="flex flex-col gap-2.5">
        {options.map((o) => {
          const on = v === o.value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                haptic("select");
                setV(o.value);
              }}
              className={cn(
                "flex min-h-[72px] items-center gap-4 rounded-lg px-4 py-3 text-left transition-[box-shadow,background-color,transform] active:scale-[0.99]",
                on ? "bg-accent-soft shadow-[inset_0_0_0_2px_var(--pv-accent)]" : "bg-surface shadow-1",
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[17px] font-[650] text-ink">{o.label}</span>
                <span className="block text-[15px] text-ink-3">{o.sub}</span>
              </span>
              <span aria-hidden className={cn("grid size-6 place-items-center rounded-full", on ? "bg-accent text-accent-ink" : "shadow-[inset_0_0_0_2px_var(--pv-line-strong)]")}>
                {on && <Check className="size-4" strokeWidth={2.6} />}
              </span>
            </button>
          );
        })}
      </div>
    </AuthPage>
  );
}

/* ---------- 5.3 score (type it, no upload) ---------- */

export function ScoreStep({ frame, step, initial, onSave }: { frame: Frame; step: PlanStep; initial: Profile["exams"][string] | undefined; onSave: (v: { score: string; year?: string; reg?: string }) => void }) {
  const id = useId();
  const [score, setScore] = useState(initial?.score ?? "");
  const [year, setYear] = useState(initial?.year ?? "");
  const [reg, setReg] = useState(initial?.reg ?? "");
  const [err, setErr] = useState<string | null>(null);
  const max = step.max ?? 100;
  const thisYear = new Date().getFullYear();
  const hasYear = step.extraFields?.some((f) => f.id === "year");
  const regField = step.extraFields?.find((f) => f.id === "reg" || f.id === "index");

  function submit() {
    const n = Number(score);
    if (!score || Number.isNaN(n) || n < 0 || n > max) {
      setErr(`Enter a number between 0 and ${max}.`);
      haptic("error");
      return;
    }
    onSave({ score: String(n), year: year || undefined, reg: reg.trim() || undefined });
  }

  return (
    <AuthPage
      back={frame.back}
      progress={frame.progress}
      topRight={frame.later}
      title={step.question}
      subtitle={step.help}
      footer={
        <Button block onClick={submit} data-testid="step-continue">
          Continue
        </Button>
      }
    >
      <div className="flex flex-col gap-2">
        <label htmlFor={id} className="text-sm font-[560] text-ink-2">
          {step.unit ?? "Score"}
        </label>
        <div className={cn("flex h-[64px] items-center gap-2 rounded-md border-[1.5px] bg-surface px-4", err ? "border-danger shadow-[0_0_0_4px_var(--pv-danger-soft)]" : "border-line focus-within:border-accent focus-within:shadow-[0_0_0_4px_var(--pv-accent-soft)]")}>
          <input
            id={id}
            inputMode="numeric"
            autoComplete="off"
            value={score}
            onChange={(e) => {
              setScore(e.target.value.replace(/\D/g, "").slice(0, String(max).length));
              setErr(null);
            }}
            aria-invalid={err ? true : undefined}
            aria-describedby={err ? `${id}-err` : undefined}
            className="tabular h-full min-w-0 flex-1 bg-transparent text-[28px] font-[650] text-ink outline-none focus-visible:outline-none"
            autoFocus
          />
          <span className="tabular text-[17px] text-ink-3">/ {max}</span>
        </div>
        {err && (
          <p id={`${id}-err`} role="alert" className="text-[13px] text-danger">
            {err}
          </p>
        )}
      </div>
      {hasYear && (
        <SelectField label="Year" value={year} onChange={(e) => setYear(e.target.value)}>
          <option value="">Choose year</option>
          {Array.from({ length: 12 }, (_, i) => thisYear - i).map((y) => (
            <option key={y}>{y}</option>
          ))}
        </SelectField>
      )}
      {regField && (
        <div className="flex flex-col gap-2">
          <label htmlFor={`${id}-reg`} className="text-sm font-[560] text-ink-2">
            {regField.label} {regField.optional && <span className="font-normal text-ink-3">(optional)</span>}
          </label>
          <input id={`${id}-reg`} value={reg} onChange={(e) => setReg(e.target.value.toUpperCase())} autoComplete="off" className="h-[54px] rounded-md border-[1.5px] border-line bg-surface px-4 text-[17px] text-ink focus:border-accent focus:shadow-[0_0_0_4px_var(--pv-accent-soft)] focus-visible:outline-none" aria-describedby={`${id}-reghint`} />
          {regField.hint && (
            <p id={`${id}-reghint`} className="text-[13px] text-ink-3">
              {regField.hint}
            </p>
          )}
        </div>
      )}
      <PrivacyFootnote />
    </AuthPage>
  );
}

/* ---------- percent / degree class ---------- */

export function PercentStep({ frame, step, initial, onSave }: { frame: Frame; step: PlanStep; initial?: string; onSave: (v: string) => void }) {
  return <ScoreStep frame={frame} step={{ ...step, max: 100, unit: step.unit ?? "Percentage" }} initial={initial ? { score: initial } : undefined} onSave={(v) => onSave(v.score)} />;
}

const CLASSES = ["First Class", "Second Class Upper", "Second Class Lower", "Third Class", "Pass", "Still studying"];

export function ClassStep({ frame, step, initial, onSave }: { frame: Frame; step: PlanStep; initial?: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(initial ?? "");
  return (
    <AuthPage
      back={frame.back}
      progress={frame.progress}
      topRight={frame.later}
      title={step.question}
      subtitle={step.help}
      footer={
        <Button block disabled={!v} onClick={() => onSave(v)} data-testid="step-continue">
          Continue
        </Button>
      }
    >
      <div role="radiogroup" aria-label={step.question} className="overflow-hidden rounded-lg bg-surface shadow-1 [&>*+*]:hairline-t">
        {CLASSES.map((c) => (
          <button key={c} type="button" role="radio" aria-checked={v === c} onClick={() => setV(c)} className="flex min-h-14 w-full items-center gap-3 px-4 text-left hover:bg-surface-2">
            <span className="flex-1 text-base text-ink">{c}</span>
            {v === c && <Check aria-hidden className="size-5 text-accent" strokeWidth={2.4} />}
          </button>
        ))}
      </div>
    </AuthPage>
  );
}

/* ---------- 13.4 contextual help bubble ---------- */

export function HelpBubble({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const calm = useCalmMotion();
  return (
    <div className="relative">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} className="inline-flex h-11 items-center gap-1.5 text-[15px] font-semibold text-accent-soft-ink" data-testid="help-bubble">
        <HelpCircle aria-hidden className="size-[18px]" strokeWidth={1.9} /> {label}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            id={id}
            role="note"
            initial={calm ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: calm ? 0.1 : 0.18 }}
            className="relative z-10 mt-1 rounded-md bg-ink p-4 text-[15px] leading-[21px] text-ink-inverse shadow-2 dark:bg-surface-3 dark:text-ink"
          >
            <span aria-hidden className="absolute -top-1.5 left-5 size-3 rotate-45 bg-ink dark:bg-surface-3" />
            {children}
            <div className="mt-3 flex justify-end">
              <button type="button" onClick={() => setOpen(false)} className="h-9 rounded-full bg-ink-inverse/15 px-4 text-sm font-semibold dark:bg-surface">
                Got it
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------- 5.7 CGPA ---------- */

export function CgpaStep({ frame, step, initial, defaultScale, onSave }: { frame: Frame; step: PlanStep; initial: Profile["cgpa"]; defaultScale: Scale; onSave: (v: { value: number; scale: Scale }) => void }) {
  const id = useId();
  const [scale, setScale] = useState<Scale>(initial?.scale === 4 || initial?.scale === 5 ? initial.scale : defaultScale);
  const [value, setValue] = useState(initial ? initial.value.toFixed(2) : "");
  const [err, setErr] = useState<string | null>(null);
  const [calc, setCalc] = useState(false);
  const n = value ? Number(value) : null;
  const cls = n !== null && !Number.isNaN(n) && n <= scale ? classOf(n, scale) : null;

  function submit() {
    if (n === null || Number.isNaN(n) || n <= 0 || n > scale) {
      setErr(`Enter your CGPA between 0.01 and ${scale}.00, like ${scale === 5 ? "4.21" : "3.40"}.`);
      haptic("error");
      return;
    }
    onSave({ value: Math.round(n * 100) / 100, scale });
  }

  return (
    <AuthPage
      back={frame.back}
      progress={frame.progress}
      topRight={frame.later}
      title={step.question}
      subtitle={step.help}
      footer={
        <Button block onClick={submit} data-testid="step-continue">
          Continue
        </Button>
      }
    >
      <Segmented<"5" | "4">
        label="Your school’s grading scale"
        value={String(scale) as "5" | "4"}
        onChange={(v) => setScale(Number(v) as Scale)}
        options={[
          { value: "5", label: "5.0 scale" },
          { value: "4", label: "4.0 scale" },
        ]}
        className="self-start [&>button]:whitespace-nowrap"
      />
      <div className="flex flex-col gap-2">
        <label htmlFor={id} className="text-sm font-[560] text-ink-2">
          CGPA
        </label>
        <div className={cn("flex h-[64px] items-center gap-2 rounded-md border-[1.5px] bg-surface px-4", err ? "border-danger shadow-[0_0_0_4px_var(--pv-danger-soft)]" : "border-line focus-within:border-accent focus-within:shadow-[0_0_0_4px_var(--pv-accent-soft)]")}>
          <input
            id={id}
            inputMode="decimal"
            autoComplete="off"
            placeholder={scale === 5 ? "4.21" : "3.40"}
            value={value}
            onChange={(e) => {
              setValue(e.target.value.replace(",", ".").replace(/[^\d.]/g, "").slice(0, 4));
              setErr(null);
            }}
            aria-invalid={err ? true : undefined}
            aria-describedby={`${id}-cls${err ? ` ${id}-err` : ""}`}
            className="tabular h-full min-w-0 flex-1 bg-transparent text-[28px] font-[650] text-ink outline-none placeholder:text-ink-3/50 focus-visible:outline-none"
          />
          <span className="tabular text-[17px] text-ink-3">/ {scale}.0</span>
        </div>
        {err ? (
          <p id={`${id}-err`} role="alert" className="text-[13px] text-danger">
            {err}
          </p>
        ) : (
          <p id={`${id}-cls`} aria-live="polite" className="min-h-5 text-[15px] font-semibold text-accent-soft-ink">
            {cls ? `${cls.label} (${cls.range})` : ""}
          </p>
        )}
      </div>
      <HelpBubble label="Where do I find this?">On your latest result slip or student portal, usually labelled “CGPA” or “CUM GPA”.</HelpBubble>
      <button type="button" onClick={() => setCalc(true)} className="flex min-h-16 items-center gap-3.5 rounded-lg bg-surface px-4 py-3 text-left shadow-1 active:scale-[0.99]" data-testid="calculate-cgpa">
        <span aria-hidden className="grid size-10 place-items-center rounded-[12px] bg-accent-soft text-accent-soft-ink">
          <Calculator className="size-5" strokeWidth={1.8} />
        </span>
        <span className="flex-1">
          <span className="block text-[16px] font-semibold text-ink">Not sure? Calculate it</span>
          <span className="block text-[14px] text-ink-3">Enter courses, units and grades</span>
        </span>
        <ChevronRight aria-hidden className="size-5 text-ink-3" />
      </button>
      <PrivacyFootnote />
      <Sheet open={calc} onClose={() => setCalc(false)} title="CGPA calculator" size="lg">
        <CgpaCalculator
          variant="sheet"
          initialScale={scale}
          saveLabel="Use this CGPA"
          onSave={(v, sc) => {
            setScale(sc);
            setValue(v.toFixed(2));
            setErr(null);
            setCalc(false);
          }}
        />
      </Sheet>
    </AuthPage>
  );
}

/* ---------- Course / field (needed for matching) ---------- */

const FIELDS: Array<{ value: string; label: string }> = [
  { value: "engineering", label: "Engineering" },
  { value: "science", label: "Science" },
  { value: "computing", label: "Computing" },
  { value: "medicine", label: "Medicine & health" },
  { value: "business", label: "Business" },
  { value: "law", label: "Law" },
  { value: "arts", label: "Arts & humanities" },
];

export function CourseStep({
  frame,
  question,
  help,
  level,
  initial,
  onSave,
}: {
  frame: Frame;
  question: string;
  help: string;
  level: Level;
  initial: Pick<Profile, "course" | "fields" | "yearOfStudy">;
  onSave: (v: Pick<Profile, "course" | "fields" | "yearOfStudy">) => void;
}) {
  const id = useId();
  const [fields, setFields] = useState<string[]>(initial.fields);
  const [course, setCourse] = useState(initial.course);
  const [year, setYear] = useState(initial.yearOfStudy);
  const [err, setErr] = useState(false);
  const years = level === "undergraduate" ? ["100 level", "200 level", "300 level", "400 level", "500 level", "600 level"] : level === "postgraduate" ? ["Master’s", "PhD", "Postgraduate diploma"] : [];
  return (
    <AuthPage
      back={frame.back}
      progress={frame.progress}
      topRight={frame.later}
      title={question}
      subtitle={help}
      footer={
        <Button
          block
          onClick={() => {
            if (!fields.length) {
              setErr(true);
              haptic("error");
              return;
            }
            onSave({ fields, course: course.trim(), yearOfStudy: year });
          }}
          data-testid="step-continue"
        >
          Continue
        </Button>
      }
    >
      <fieldset className="flex flex-col gap-2.5">
        <legend className="mb-2.5 text-sm font-[560] text-ink-2">Area</legend>
        <div className="flex flex-wrap gap-2">
          {FIELDS.map((f) => {
            const on = fields.includes(f.value);
            return (
              <button
                key={f.value}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  haptic("select");
                  setErr(false);
                  setFields((x) => (on ? x.filter((v) => v !== f.value) : [...x, f.value]));
                }}
                className={cn(
                  "inline-flex h-11 items-center gap-1.5 rounded-full px-4 text-[15px] font-semibold transition-[background-color,color,transform] active:scale-95",
                  on ? "bg-accent text-accent-ink" : "bg-surface text-ink-2 shadow-[inset_0_0_0_1px_var(--pv-line-strong)]",
                )}
              >
                {on && <Check aria-hidden className="size-4" strokeWidth={2.6} />}
                {f.label}
              </button>
            );
          })}
        </div>
        {err && (
          <p role="alert" className="text-[13px] text-danger">
            Pick at least one area so we can match scholarships for it.
          </p>
        )}
      </fieldset>
      <div className="flex flex-col gap-2">
        <label htmlFor={id} className="text-sm font-[560] text-ink-2">
          Course <span className="font-normal text-ink-3">(optional)</span>
        </label>
        <input
          id={id}
          value={course}
          onChange={(e) => setCourse(e.target.value)}
          placeholder={level === "secondary" ? "e.g. Medicine" : "e.g. Electrical & Electronic Engineering"}
          autoComplete="off"
          className="h-[54px] rounded-md border-[1.5px] border-line bg-surface px-4 text-[17px] text-ink placeholder:text-ink-3 focus:border-accent focus:shadow-[0_0_0_4px_var(--pv-accent-soft)] focus-visible:outline-none"
        />
      </div>
      {years.length > 0 && (
        <SelectField label="Year of study" value={year} onChange={(e) => setYear(e.target.value)}>
          <option value="">Choose</option>
          {years.map((y) => (
            <option key={y}>{y}</option>
          ))}
        </SelectField>
      )}
    </AuthPage>
  );
}
