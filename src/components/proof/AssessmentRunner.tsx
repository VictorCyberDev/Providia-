"use client";

import { useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import type { PublicAssessment } from "@/domain/mastery/scorer";
import { masteryCall, statusText } from "./api";

interface Result { score: number; passed: boolean; threshold: number; items: Array<{ id: string; correct: boolean }>; explanations: Record<string, string>; evidenceRecorded: string[] }

export function AssessmentRunner({ assessment }: { assessment: PublicAssessment }) {
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  async function submit() {
    setBusy(true);
    setErr(null);
    const r = await masteryCall<Result>(`/api/mastery/assessments/${assessment.id}/attempt`, { body: { answers } });
    setBusy(false);
    if (r.ok && r.data) setResult(r.data);
    else setErr(statusText(r.status, r.data));
  }
  const set = (id: string, v: unknown) => setAnswers((a) => ({ ...a, [id]: v }));

  if (result) {
    const wrong = new Set(result.items.filter((i) => !i.correct).map((i) => i.id));
    return (
      <section className="space-y-4" data-testid="assessment-result" aria-live="polite">
        <div className="rounded-lg bg-surface p-5 shadow-1">
          <h2 className="text-xl font-[650] text-ink">{result.passed ? "Passed" : "Not passed yet"}: {Math.round(result.score * 100)}%</h2>
          <p className="mt-1 text-[15px] leading-6 text-ink-2">The pass mark is {Math.round(result.threshold * 100)}%. {result.passed ? (result.evidenceRecorded.length ? "Recorded as assessed evidence. Assessed is not the same as demonstrated: a project or simulation shows you can apply it." : "You had already recorded this assessment.") : "Nothing was recorded. You can try again."}</p>
        </div>
        <ol className="space-y-3">
          {assessment.items.map((it, i) => (
            <li key={it.id} className="rounded-lg bg-surface p-4 shadow-1">
              <p className="flex items-start gap-2 text-[15px] leading-6 text-ink">{wrong.has(it.id) ? <XCircle aria-label="incorrect" className="mt-1 size-4 shrink-0 text-danger" /> : <CheckCircle2 aria-label="correct" className="mt-1 size-4 shrink-0 text-success" />}<span>{i + 1}. {it.prompt}</span></p>
              {wrong.has(it.id) && result.explanations[it.id] && <p className="mt-1 pl-6 text-[14px] leading-5 text-ink-3">{result.explanations[it.id]}</p>}
            </li>
          ))}
        </ol>
        <div className="flex gap-3">{!result.passed && <Button onClick={() => { setResult(null); setAnswers({}); }}>Try again</Button>}<Button href="/app/proof" variant="ghost">Back to proof</Button></div>
      </section>
    );
  }

  return (
    <div className="space-y-5" data-testid="assessment-runner">
      <ol className="space-y-4">
        {assessment.items.map((it, i) => (
          <li key={it.id}>
            <fieldset className="rounded-lg bg-surface p-4 shadow-1">
              <legend className="px-1 text-[15px] font-[600] leading-6 text-ink">{i + 1}. {it.prompt}</legend>
              {it.type === "mcq" && it.options?.map((o) => (
                <label key={o.id} className="flex min-h-11 items-center gap-3 text-[15px] text-ink-2"><input type="radio" name={it.id} checked={answers[it.id] === o.id} onChange={() => set(it.id, o.id)} />{o.text}</label>
              ))}
              {it.type === "multi" && it.options?.map((o) => {
                const cur = (answers[it.id] as string[] | undefined) ?? [];
                return <label key={o.id} className="flex min-h-11 items-center gap-3 text-[15px] text-ink-2"><input type="checkbox" checked={cur.includes(o.id)} onChange={(e) => set(it.id, e.target.checked ? [...cur, o.id] : cur.filter((x) => x !== o.id))} />{o.text}</label>;
              })}
              {it.type === "order" && <OrderInput options={it.options ?? []} value={(answers[it.id] as string[] | undefined) ?? []} onChange={(v) => set(it.id, v)} />}
              {it.type === "numeric" && <TextField label={it.unit ? `Answer (${it.unit})` : "Answer"} inputMode="decimal" value={String(answers[it.id] ?? "")} onChange={(e) => set(it.id, e.target.value)} />}
              {it.type === "short" && <TextField label="Answer" value={String(answers[it.id] ?? "")} onChange={(e) => set(it.id, e.target.value)} maxLength={200} />}
            </fieldset>
          </li>
        ))}
      </ol>
      {err && <p role="alert" className="text-[14px] text-danger">{err}</p>}
      <Button loading={busy} onClick={submit}>Submit answers</Button>
    </div>
  );
}

/** Ordering by choosing items in sequence; tap a chosen item to remove it and everything after it. */
function OrderInput({ options, value, onChange }: { options: Array<{ id: string; text: string }>; value: string[]; onChange: (v: string[]) => void }) {
  const left = options.filter((o) => !value.includes(o.id));
  return (
    <div className="space-y-2">
      <p className="text-[13px] text-ink-3">Choose the steps in order, first to last. Tap a chosen step to undo from there.</p>
      <ol className="space-y-1">{value.map((id, i) => <li key={id}><button type="button" className="min-h-11 w-full rounded-md bg-accent-soft px-3 text-left text-[15px] text-accent-soft-ink" onClick={() => onChange(value.slice(0, i))}>{i + 1}. {options.find((o) => o.id === id)?.text}</button></li>)}</ol>
      <div className="flex flex-wrap gap-2">{left.map((o) => <button key={o.id} type="button" className="min-h-11 rounded-md bg-surface-2 px-3 text-left text-[15px] text-ink-2" onClick={() => onChange([...value, o.id])}>{o.text}</button>)}</div>
    </div>
  );
}
