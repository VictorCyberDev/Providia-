"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { SelectField, TextArea, TextField } from "@/components/ui/Field";
import type { PublicSimulation } from "@/lib/mastery/content";
import { masteryCall, statusText, type SubmissionViewData } from "./api";
import { SubmissionResult } from "./SubmissionResult";

type Answers = Record<string, Record<string, unknown>>;
type Field = PublicSimulation["stages"][number]["fields"][number];

export function SimulationRunner({ sim }: { sim: PublicSimulation }) {
  const [answers, setAnswers] = useState<Answers>({});
  const [stage, setStage] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<SubmissionViewData | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(false);

  useEffect(() => {
    let off = false;
    void masteryCall<{ answers: Answers }>(`/api/mastery/simulations/${sim.id}/run`).then((r) => {
      if (off) return;
      if (r.ok && r.data) setAnswers(r.data.answers ?? {});
      else if (r.status === 401 || r.status === 503) setErr(statusText(r.status, r.data));
      setLoaded(true);
    });
    return () => {
      off = true;
    };
  }, [sim.id]);

  function change(stageId: string, fieldId: string, value: unknown) {
    dirty.current = true;
    setAnswers((a) => ({ ...a, [stageId]: { ...(a[stageId] ?? {}), [fieldId]: value } }));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), 1500);
  }

  async function save(next?: Answers) {
    setSaved("saving");
    const r = await masteryCall(`/api/mastery/simulations/${sim.id}/run`, { method: "PUT", body: { answers: next ?? answersRef.current } });
    setSaved(r.ok ? "saved" : "failed");
    if (r.ok) dirty.current = false;
  }
  const answersRef = useRef(answers);
  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  async function submit() {
    if (timer.current) clearTimeout(timer.current);
    setBusy(true);
    setErr(null);
    const r = await masteryCall<{ submission: SubmissionViewData }>("/api/mastery/submissions", { body: { taskKind: "simulation", taskId: sim.id, answers } });
    setBusy(false);
    if (r.ok && r.data?.submission) setResult(r.data.submission);
    else setErr(statusText(r.status, r.data));
  }

  if (result) return <SubmissionResult initial={result} retryHref={`/app/proof/simulations/${sim.id}`} />;
  const st = sim.stages[stage];
  const last = stage === sim.stages.length - 1;

  return (
    <div className="space-y-6" data-testid="simulation-runner">
      <section className="rounded-lg bg-surface p-5 shadow-1">
        <Badge tone="outline">Synthetic data</Badge>
        <p className="mt-3 text-[15px] leading-6 text-ink-2">{sim.scenario}</p>
        <p className="mt-3 text-[13px] leading-5 text-ink-3">{sim.syntheticNotice}</p>
      </section>

      <nav aria-label="Stages" className="flex flex-wrap gap-2">
        {sim.stages.map((s, i) => (
          <button key={s.id} type="button" onClick={() => setStage(i)} aria-current={i === stage ? "step" : undefined} className={`min-h-11 rounded-full px-4 text-[14px] font-semibold ${i === stage ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink-2"}`}>
            {i + 1}. {s.title}
          </button>
        ))}
      </nav>

      <section key={st.id} aria-labelledby="stage-title" className="space-y-5">
        <div>
          <h2 id="stage-title" className="text-xl font-[650] text-ink">{st.title}</h2>
          <p className="mt-2 text-[15px] leading-6 text-ink-2">{st.brief}</p>
        </div>
        {st.inputs.map((inp) => (
          <figure key={inp.id} className="rounded-lg bg-surface p-4 shadow-1">
            <figcaption className="mb-2 text-[13px] font-semibold text-ink-3">{inp.title}</figcaption>
            <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words text-[12.5px] leading-5 text-ink-2" tabIndex={0}>{inp.content}</pre>
          </figure>
        ))}
        {st.fields.map((f) => (
          <FieldInput key={f.id} field={f} value={answers[st.id]?.[f.id]} onChange={(v) => change(st.id, f.id, v)} disabled={!loaded} />
        ))}
      </section>

      <details className="rounded-lg bg-surface-2 p-4 text-[14px] leading-5 text-ink-2">
        <summary className="cursor-pointer font-semibold text-ink">How this is evaluated</summary>
        <p className="mt-2">Required checks (all must pass):</p>
        <ul className="list-disc pl-5">{sim.rubric.required.map((r) => <li key={r}>{r}</li>)}</ul>
        <p className="mt-2">Judged by a person or an automated evaluator that only proposes scores:</p>
        <ul className="list-disc pl-5">{sim.rubric.judged.map((j) => <li key={j.id}><strong>{j.label}.</strong> {j.descriptor}</li>)}</ul>
      </details>

      {err && <p role="alert" className="text-[14px] text-danger">{err}</p>}
      <div className="flex flex-wrap items-center gap-3">
        {stage > 0 && <Button variant="secondary" onClick={() => setStage(stage - 1)}>Previous stage</Button>}
        {!last && <Button onClick={() => { setStage(stage + 1); void save(); }}>Next stage</Button>}
        {last && <Button loading={busy} onClick={submit}>Submit for evaluation</Button>}
        <span className="text-[13px] text-ink-3" aria-live="polite">{saved === "saving" ? "Saving…" : saved === "saved" ? "Progress saved" : saved === "failed" ? "Could not save progress. Your answers are still on this page." : ""}</span>
      </div>
    </div>
  );
}

function FieldInput({ field, value, onChange, disabled }: { field: Field; value: unknown; onChange: (v: unknown) => void; disabled: boolean }) {
  if (field.type === "text") return <TextField label={field.label} hint={field.help} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value)} disabled={disabled} maxLength={400} />;
  if (field.type === "number") return <TextField label={field.label} hint={field.help} inputMode="decimal" value={value === undefined ? "" : String(value)} onChange={(e) => onChange(e.target.value === "" ? undefined : e.target.value)} disabled={disabled} />;
  if (field.type === "longtext" || field.type === "json") return <TextArea label={field.label} hint={field.help} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value)} disabled={disabled} className={field.type === "json" ? "min-h-56 font-mono text-[14px]" : "min-h-48"} spellCheck={field.type !== "json"} />;
  if (field.type === "select")
    return (
      <SelectField label={field.label} hint={field.help} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value || undefined)} disabled={disabled}>
        <option value="">Choose…</option>
        {field.options.map((o) => <option key={o.id} value={o.id}>{o.text}</option>)}
      </SelectField>
    );
  const map = (value && typeof value === "object" ? value : {}) as Record<string, string>;
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-[560] text-ink-2">{field.label}</legend>
      {field.rows.map((row) => (
        <SelectField key={row.id} label={row.label} value={map[row.id] ?? ""} onChange={(e) => onChange({ ...map, [row.id]: e.target.value })} disabled={disabled}>
          <option value="">Choose…</option>
          {field.options.map((o) => <option key={o.id} value={o.id}>{o.text}</option>)}
        </SelectField>
      ))}
    </fieldset>
  );
}
