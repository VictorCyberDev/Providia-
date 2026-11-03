"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Lock, TrendingUp } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { DEMO_TODAY, getOpportunity } from "@/data";
import { DEGREE_CLASSES, makeAcademicResult } from "@/domain/academic/result";
import { resultExperience, resultPrompt, type ResultExperience } from "@/domain/academic/terms";
import type { AcademicResult } from "@/domain/context/types";
import { assessMatch, intelProfileOf } from "@/lib/intel";
import { trackProduct } from "@/lib/product-events";
import { setState, useStore, type Profile, type State } from "@/lib/store";
import { CgpaCalculator } from "./CgpaCalculator";
import { fmt } from "./cgpa";

const selProfile = (s: State) => s.profile;
const LEGACY_SCALES = new Set([4, 5, 7, 10]);

/** Save the result exactly as reported, and keep the legacy `cgpa` slot in step where the old matcher can read it. */
function withResult(p: Profile, r: AcademicResult): Profile {
  const legacy = (r.system === "gpa" || r.system === "cgpa") && r.rawValue !== undefined && r.rawScale !== undefined && LEGACY_SCALES.has(r.rawScale) ? { value: r.rawValue, scale: r.rawScale as 4 | 5 | 7 | 10 } : p.cgpa;
  return { ...p, result: r, cgpa: legacy };
}

function ResultEntry({ exp, country, onSave }: { exp: ResultExperience; country: string; onSave: (r: AcademicResult) => void }) {
  const [value, setValue] = useState("");
  const [scale, setScale] = useState(String(exp.defaultScale ?? ""));
  const [cls, setCls] = useState("");
  const [error, setError] = useState<string | null>(null);
  const isClass = exp.system === "degree_class";
  const needsScale = exp.system === "gpa" || exp.system === "cgpa" || exp.system === "custom";
  return (
    <form
      className="space-y-4 rounded-xl bg-surface p-5 shadow-1"
      onSubmit={(e) => {
        e.preventDefault();
        const r = makeAcademicResult(isClass ? { system: "degree_class", classLabel: cls, educationCountry: country } : { system: exp.system, rawValue: Number(value), ...(needsScale ? { rawScale: Number(scale) } : {}), educationCountry: country });
        if (!r.ok) return setError(r.reason);
        setError(null);
        onSave(r.result);
      }}
    >
      {isClass ? (
        <div className="space-y-2">
          <label htmlFor="class" className="block text-sm font-[560] text-ink-2">Class on your certificate</label>
          <select id="class" value={cls} onChange={(e) => setCls(e.target.value)} className="block min-h-[54px] w-full rounded-md border-[1.5px] border-line bg-surface px-4 text-[17px] text-ink">
            <option value="">Choose</option>
            {DEGREE_CLASSES.map((c) => (
              <option key={c} value={c}>{c === "First" ? "First class" : c}</option>
            ))}
          </select>
        </div>
      ) : (
        <>
          <TextField label={exp.term} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} error={error} hint={exp.lowerIsBetter ? "1.0 is the best grade." : undefined} />
          {needsScale && <TextField label="Out of" inputMode="decimal" value={scale} onChange={(e) => setScale(e.target.value)} hint="The top of your scale, for example 4, 5, 7 or 10." />}
        </>
      )}
      {isClass && error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      <p className="text-[13px] leading-5 text-ink-3">{exp.helper}</p>
      <Button type="submit" size="md" block>Save to profile</Button>
    </form>
  );
}

/**
 * /app/tools/cgpa: the result flow in the student's own vocabulary (CGPA, GPA, marks, degree class, Abitur...). It is
 * normally reached from a requirement ("Add your GPA to check Scholarship X": ?for=<scholarship>&app=<application>) and can
 * also be opened directly. After saving, it shows what the result changed.
 */
export function CgpaTool() {
  const profile = useStore(selProfile);
  const sp = useSearchParams();
  const oppId = sp.get("for");
  const appId = sp.get("app");
  const opp = oppId ? getOpportunity(oppId) : undefined;
  const exp = resultExperience(profile.country, profile.level || undefined);
  const prompt = resultPrompt(profile.country, profile.level || undefined, opp?.shortTitle);
  const coverageOf = (p: Profile) => (opp ? assessMatch(opp, intelProfileOf(p, false), DEMO_TODAY).coverage : null);
  const before = useRef(coverageOf(profile));
  useEffect(() => {
    if (opp) trackProduct("profile_requirement_requested", { type: "academic_result" });
  }, [opp]);
  const [after, setAfter] = useState<{ from: number | null; to: number | null; label: string } | null>(null);
  const saved = profile.result ?? (profile.cgpa ? { displayLabel: `${exp.term} ${fmt(profile.cgpa.value)} / ${profile.cgpa.scale}` } : null);
  const back = appId ? `/app/applications/${appId}` : opp ? `/app/s/${opp.slug}` : "/app/explore";

  const save = (r: AcademicResult) => {
    const next = withResult(profile, r);
    setState((s) => ({ ...s, profile: withResult(s.profile, r) }));
    trackProduct("profile_requirement_completed", { type: "academic_result", system: r.system });
    const to = coverageOf(next);
    setAfter({ from: before.current, to, label: r.displayLabel });
    if (before.current !== null && to !== null && to > before.current) trackProduct("match_confidence_changed", { from: Math.round(before.current * 100), to: Math.round(to * 100) });
    toast(`Saved to your profile: ${r.displayLabel}.`);
  };

  const improved = useMemo(() => after && after.from !== null && after.to !== null && after.to > after.from, [after]);

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <PageHeader
        eyebrow={opp ? opp.shortTitle : undefined}
        title={opp ? prompt.title : exp.calculator ? `Calculate your ${exp.term}` : `Add your ${exp.term}`}
        subtitle={opp ? prompt.explanation : saved ? <>In your profile: <b className="tabular font-semibold text-ink">{saved.displayLabel}</b></> : "Providia keeps your result exactly as your school reports it."}
      />

      {after && (
        <section role="status" aria-live="polite" className="rounded-xl bg-accent-soft p-4 text-accent-soft-ink" data-testid="result-saved">
          <p className="flex items-center gap-2 text-[15px] font-[650]"><TrendingUp aria-hidden className="size-4" /> {improved ? "Match confidence improved" : "Saved"}</p>
          {improved ? (
            <p className="mt-1 text-[14px] leading-5">
              <b className="tabular">{Math.round((after.from ?? 0) * 100)}% → {Math.round((after.to ?? 0) * 100)}%</b>. Your {exp.term} let Providia check the academic requirement for {opp?.shortTitle}.
            </p>
          ) : (
            <p className="mt-1 text-[14px] leading-5">{after.label} is in your profile. Providia uses it to check academic requirements.</p>
          )}
          <div className="mt-3">
            <Button href={back} size="sm" iconRight={<ArrowRight aria-hidden className="size-4" />}>{appId ? "Back to your application" : opp ? "Back to the scholarship" : "See my scholarships"}</Button>
          </div>
        </section>
      )}

      {exp.calculator ? (
        <CgpaCalculator initialScale={(profile.cgpa?.scale === 4 ? 4 : exp.defaultScale === 4 ? 4 : 5) as 4 | 5} onSave={(value, scale) => {
          const r = makeAcademicResult({ system: exp.system === "gpa" ? "gpa" : "cgpa", rawValue: value, rawScale: scale, educationCountry: profile.country });
          if (r.ok) save(r.result);
        }} />
      ) : (
        <ResultEntry exp={exp} country={profile.country} onSave={save} />
      )}
      <p className="flex items-center gap-2 text-[13px] text-ink-3">
        <Lock aria-hidden className="size-3.5" strokeWidth={1.8} /> {exp.calculator ? `Your courses stay on this device. Only the ${exp.term} you save goes to your profile.` : `Only the ${exp.term} you save goes to your profile.`}
      </p>
    </div>
  );
}
