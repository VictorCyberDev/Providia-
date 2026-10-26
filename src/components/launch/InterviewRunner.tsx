"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { Badge, type Tone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { TextArea } from "@/components/ui/Field";
import { Skeleton, StateView } from "@/components/ui/States";
import type { InterviewEvaluation } from "@/domain/launch/interview-eval";
import type { AnswerView, SessionSummary } from "@/lib/launch/interview-service";
import { launchCall, statusText } from "./api";

const BAND: Record<InterviewEvaluation["band"], { text: string; tone: Tone }> = {
  thorough: { text: "Covers most expected points", tone: "success" },
  partial: { text: "Covers some expected points", tone: "info" },
  thin: { text: "Covers few expected points", tone: "warning" },
  "too-short": { text: "Too short to judge", tone: "neutral" },
};
const LEVEL: Record<string, Tone> = { strong: "success", adequate: "info", weak: "warning" };
const wordCount = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);

function Evaluation({ r }: { r: AnswerView }) {
  const e = r.evaluation;
  const band = BAND[e.band];
  return (
    <div className="mt-4 space-y-4 rounded-lg bg-surface-2 p-4 sm:p-5" data-testid="interview-evaluation">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={band.tone}>{band.text}</Badge>
        <Badge tone="outline">Coverage {Math.round(e.score * 100)}%</Badge>
      </div>
      <p className="text-[13px] leading-5 text-ink-3">{e.note}</p>
      {e.flags.length > 0 && <ul className="list-disc space-y-1 pl-5 text-[14px] text-ink-2">{e.flags.map((f, i) => <li key={i}>{f}</li>)}</ul>}

      <div>
        <h4 className="text-[15px] font-[650] text-ink">Points a strong answer includes</h4>
        <ul className="mt-2 space-y-3">
          {e.criteria.map((c) => (
            <li key={c.id}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[14px] font-[600] text-ink">{c.label}</span>
                <Badge tone={LEVEL[c.level]!}>{c.level}</Badge>
              </div>
              <p className="mt-0.5 text-[13px] leading-5 text-ink-3">{c.descriptor}</p>
              <ul className="mt-1 space-y-0.5 text-[14px] leading-5">
                {c.matched.map((m) => <li key={m} className="flex gap-2 text-ink-2"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-accent" />{m}</li>)}
                {c.missing.map((m) => <li key={m} className="flex gap-2 text-ink-3"><X aria-hidden className="mt-0.5 size-4 shrink-0" />Not found: {m}</li>)}
              </ul>
            </li>
          ))}
        </ul>
      </div>

      {e.advice.length > 0 && (
        <div>
          <h4 className="text-[15px] font-[650] text-ink">What to add next time</h4>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-[14px] leading-5 text-ink-2">{e.advice.map((a, i) => <li key={i}>{a}</li>)}</ul>
        </div>
      )}

      {r.ai && (
        <div data-testid="ai-feedback">
          <h4 className="text-[15px] font-[650] text-ink">AI suggestion <span className="font-[500] text-ink-3">(advice only, unverified)</span></h4>
          <p className="mt-0.5 text-[13px] leading-5 text-ink-3">Written by an AI model from your answer. It can be wrong, it does not change your coverage, and it is never evidence of skill.</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-[14px] leading-5 text-ink-2">
            {r.ai.feedback.strengths.map((s, i) => <li key={`s${i}`}>{s}</li>)}
            {r.ai.feedback.improvements.map((s, i) => <li key={`i${i}`}>{s}</li>)}
          </ul>
          {r.ai.feedback.tip && <p className="mt-1 text-[14px] text-ink-2">Tip: {r.ai.feedback.tip}</p>}
        </div>
      )}

      <details>
        <summary className="min-h-6 cursor-pointer py-1 text-[14px] font-[600] text-accent-soft-ink">What an interviewer looks for, and the red flags</summary>
        <div className="mt-2 space-y-3 text-[14px] leading-5 text-ink-2">
          <div><p className="font-[650] text-ink">A strong answer shows</p><ul className="mt-1 list-disc space-y-1 pl-5">{r.reveal.strongAnswerDemonstrates.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
          <div><p className="font-[650] text-ink">Red flags</p><ul className="mt-1 list-disc space-y-1 pl-5">{r.reveal.redFlags.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
        </div>
      </details>
    </div>
  );
}

export function InterviewRunner({ id }: { id: string }) {
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [msg, setMsg] = useState("");
  const [answer, setAnswer] = useState("");
  const [useAi, setUseAi] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<{ questionId: string; result: AnswerView } | null>(null);
  const started = useRef<number | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const submitBtn = useRef<HTMLButtonElement>(null);
  const shownQuestion = useRef<string | null>(null);

  const fetchSummary = () => launchCall<{ summary: SessionSummary }>(`/api/launch/interviews/sessions/${id}`);
  const apply = (r: Awaited<ReturnType<typeof fetchSummary>>) => {
    if (r.ok && r.data) {
      setSummary(r.data.summary);
      setState("ready");
    } else {
      setMsg(statusText(r.status, r.data));
      setState("error");
    }
  };
  useEffect(() => {
    let off = false;
    void launchCall<{ summary: SessionSummary }>(`/api/launch/interviews/sessions/${id}`).then((r) => {
      if (off) return;
      if (r.ok && r.data) {
        setSummary(r.data.summary);
        setState("ready");
      } else {
        setMsg(statusText(r.status, r.data));
        setState("error");
      }
    });
    return () => {
      off = true;
    };
  }, [id]);

  const current = useMemo(() => summary?.session.questions.find((q) => !q.answered) ?? null, [summary]);
  // Answering swaps the question under the learner; move focus to the new question heading so keyboard and screen reader users land on it.
  const currentId = current?.id ?? null;
  useEffect(() => {
    if (shownQuestion.current !== null && currentId !== shownQuestion.current) heading.current?.focus();
    shownQuestion.current = currentId ?? shownQuestion.current;
  }, [currentId]);
  const showing = last && summary?.session.questions.find((q) => q.id === last.questionId);

  // The shared Button is disabled while loading, which makes the browser drop focus to <body>. After a failed request put it back
  // once the button is enabled again (the effect below runs after that commit).
  const needFocus = useRef(false);
  const restoreFocus = () => {
    needFocus.current = true;
  };
  useEffect(() => {
    if (!busy && needFocus.current) {
      needFocus.current = false;
      if (document.activeElement === document.body || document.activeElement === null) submitBtn.current?.focus();
    }
  }, [busy, error]);

  const submit = async () => {
    if (!current) return;
    setBusy(true);
    setError(null);
    const duration = started.current ? Math.round((Date.now() - started.current) / 1000) : undefined;
    const r = await launchCall<{ result: AnswerView }>(`/api/launch/interviews/sessions/${id}/answers`, { method: "POST", body: { questionId: current.id, answer, durationSeconds: duration, aiFeedback: useAi } });
    setBusy(false);
    if (!r.ok || !r.data) {
      setError(statusText(r.status, r.data));
      restoreFocus();
      return;
    }
    setLast({ questionId: current.id, result: r.data.result });
    setAnswer("");
    started.current = null;
    apply(await fetchSummary());
  };

  const finish = async () => {
    setBusy(true);
    const r = await launchCall<{ summary: SessionSummary }>(`/api/launch/interviews/sessions/${id}/complete`, { method: "POST", body: {} });
    setBusy(false);
    if (!r.ok || !r.data) {
      setError(statusText(r.status, r.data));
      restoreFocus();
      return;
    }
    setSummary(r.data.summary);
    setLast(null);
  };

  if (state === "loading") return <Skeleton className="h-64" />;
  if (state === "error" || !summary) return <StateView tone="warning" title="This session could not be opened" body={msg} action={<Button href="/app/launch/interviews" variant="secondary">Back to practice</Button>} />;

  const s = summary.session;
  const done = s.status !== "active";
  const q = current;
  const words = wordCount(answer);

  return (
    <div className="space-y-6" data-testid="interview-runner">
      <p className="text-[14px] text-ink-3">{s.roleName ? `${s.roleName} · ` : ""}{s.answered} of {s.total} answered{s.status === "completed" ? " · finished" : ""}</p>

      {done ? (
        <section className="rounded-lg bg-surface p-5 shadow-1 sm:p-6" aria-labelledby="done-title" data-testid="interview-summary">
          <h2 id="done-title" className="text-[20px] font-[680] text-ink">Session summary</h2>
          <p className="mt-1 text-[14px] leading-5 text-ink-3">Coverage is the share of expected points your answers included. It is not a measure of how an interviewer would rate you, and it is not evidence of skill.</p>
          <p className="mt-3 text-[16px] text-ink">{summary.coverage === null ? "No answers were scored." : `Overall coverage ${Math.round(summary.coverage * 100)}%.`}</p>
          <ul className="mt-3 space-y-2">
            {summary.byCompetency.map((c) => (
              <li key={c.competency} className="flex flex-wrap items-center justify-between gap-2 text-[14px]"><span className="text-ink-2">{c.label}</span><span className="text-ink-3">{Math.round(c.coverage * 100)}%</span></li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button href="/app/launch/interviews" variant="primary" size="md">Practise again</Button>
            <Button href="/app/launch" variant="secondary" size="md">Back to Career launch</Button>
          </div>
        </section>
      ) : (
        <>
          {q ? (
            <section className="rounded-lg bg-surface p-5 shadow-1 sm:p-6" aria-labelledby="q-title">
              <div className="flex flex-wrap gap-2">
                <Badge tone="outline">{q.competencyLabel}</Badge>
                <Badge tone="neutral">{q.difficulty}</Badge>
              </div>
              <h2 id="q-title" ref={heading} tabIndex={-1} className="mt-3 text-[19px] font-[650] leading-7 text-ink outline-none">{q.prompt}</h2>
              {q.reason && <p className="mt-1 text-[13px] leading-5 text-ink-3">Why this question: {q.reason}</p>}
              <div className="mt-4">
                <TextArea
                  label="Your answer"
                  rows={9}
                  value={answer}
                  onChange={(e) => {
                    started.current ??= Date.now();
                    setAnswer(e.target.value);
                  }}
                  hint={`${q.format === "star" ? "Set the scene, say your task, what you did and the result. " : ""}Aim for ${q.minWords} to ${q.maxWords} words. ${words} so far.`}
                  maxLength={8000}
                />
              </div>
              <label className="mt-3 flex items-start gap-2 text-[14px] leading-5 text-ink-2">
                <input type="checkbox" className="mt-1 size-4 accent-[var(--pv-accent)]" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} />
                <span>Also ask for AI suggestions on my answer (optional). They are advice only and can be wrong.</span>
              </label>
              {error && <p role="alert" className="mt-3 text-[14px] text-danger">{error}</p>}
              <div className="mt-4 flex flex-wrap gap-3">
                <Button ref={submitBtn} onClick={() => void submit()} loading={busy} disabled={!answer.trim()}>Submit answer</Button>
                {s.answered > 0 && <Button variant="quiet" onClick={() => void finish()} disabled={busy}>Finish now</Button>}
              </div>
            </section>
          ) : (
            <section className="rounded-lg bg-surface p-5 shadow-1 sm:p-6">
              <h2 ref={heading} tabIndex={-1} className="text-[19px] font-[650] text-ink outline-none">All questions answered</h2>
              {error && <p role="alert" className="mt-3 text-[14px] text-danger">{error}</p>}
              <div className="mt-4"><Button ref={submitBtn} onClick={() => void finish()} loading={busy}>See your summary</Button></div>
            </section>
          )}
        </>
      )}

      {/* The live region is always mounted so the feedback is announced when it arrives. */}
      <div role="status">
        {last && showing && !done && (
          <div>
            <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">Feedback on your last answer</p>
            <Evaluation r={last.result} />
          </div>
        )}
      </div>

      {done && summary.answers.length > 0 && (
        <section className="space-y-3" aria-label="Your answers">
          {summary.answers.map((a) => (
            <details key={a.questionId} className="rounded-lg bg-surface p-4 shadow-1">
              <summary className="min-h-6 cursor-pointer py-1 text-[14px] font-[600] text-ink">{a.prompt}</summary>
              <p className="mt-2 whitespace-pre-wrap text-[14px] leading-5 text-ink-2">{a.answer}</p>
              {a.evaluation && <p className="mt-2 text-[13px] text-ink-3">Coverage {Math.round(a.evaluation.score * 100)}%. {a.evaluation.advice[0] ?? ""}</p>}
            </details>
          ))}
        </section>
      )}
      <p className="text-[13px]"><Link href="/app/launch/interviews" className="text-accent-soft-ink underline">All practice sessions</Link></p>
    </div>
  );
}
