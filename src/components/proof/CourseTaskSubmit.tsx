"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { TextArea } from "@/components/ui/Field";
import { masteryCall, statusText, type SubmissionViewData } from "./api";
import { SubmissionResult } from "./SubmissionResult";

export interface CourseTaskPublic {
  kind: "course_project" | "course_simulation";
  courseSlug: string;
  courseTitle: string;
  courseVersion: string;
  title: string;
  brief: string;
  /** Deliverables (project) or tasks (simulation), in the order the answers are numbered. */
  prompts: string[];
  minWords: number;
  judged: Array<{ id: string; label: string; descriptor: string }>;
  notProven: readonly string[];
}

/** Submit a course project or simulation: one answer per deliverable or task. The server picks the rubric and the outcome; nothing here can. */
export function CourseTaskSubmit({ task }: { task: CourseTaskPublic }) {
  const sim = task.kind === "course_simulation";
  const [answers, setAnswers] = useState<string[]>(() => task.prompts.map(() => ""));
  const [links, setLinks] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<SubmissionViewData | null>(null);

  async function submit() {
    setBusy(true);
    setErr(null);
    const r = await masteryCall<{ submission: SubmissionViewData }>("/api/mastery/submissions", {
      body: { taskKind: task.kind, courseSlug: task.courseSlug, [sim ? "tasks" : "deliverables"]: answers, links: links.split(/\s+/).filter(Boolean) },
    });
    setBusy(false);
    if (r.ok && r.data?.submission) setResult(r.data.submission);
    else setErr(r.status === 409 ? ((r.data as { message?: string } | null)?.message ?? statusText(r.status, r.data)) : statusText(r.status, r.data));
  }

  if (result) return <SubmissionResult initial={result} retryHref={`/app/proof/courses/${task.courseSlug}/${sim ? "simulation" : "project"}`} />;

  return (
    <div className="space-y-6" data-testid="course-task-submit">
      <section className="rounded-lg bg-surface p-5 shadow-1">
        <p className="text-[13px] text-ink-3">{task.courseTitle} · version {task.courseVersion}</p>
        <p className="mt-2 whitespace-pre-line text-[15px] leading-6 text-ink-2">{task.brief}</p>
      </section>

      {task.prompts.map((p, i) => (
        <TextArea
          key={p}
          label={`${sim ? "Task" : "Deliverable"} ${i + 1}: ${p}`}
          value={answers[i] ?? ""}
          onChange={(e) => setAnswers((a) => a.map((x, k) => (k === i ? e.target.value : x)))}
          className="min-h-40"
          hint={`At least ${task.minWords} words, in your own words.`}
        />
      ))}
      {!sim && <TextArea label="Public https links (optional, one per line)" value={links} onChange={(e) => setLinks(e.target.value)} className="min-h-20" hint="Shown to the reviewer; Providia does not open them." spellCheck={false} />}

      <details className="rounded-lg bg-surface-2 p-4 text-[14px] leading-5 text-ink-2">
        <summary className="cursor-pointer font-semibold text-ink">How this is evaluated, and what acceptance means</summary>
        <p className="mt-2">Providia checks that every part is answered at some length and that no two answers are the same text. That proves effort, not correctness.</p>
        <p className="mt-2">A person decides whether the work meets the course rubric, with an automated evaluator that only proposes scores. Nothing is recorded as evidence until a person accepts it. The rubric:</p>
        <ul className="list-disc pl-5">{task.judged.map((j) => <li key={j.id}><strong>{j.label}.</strong> {j.descriptor}</li>)}</ul>
        <p className="mt-2 font-semibold text-ink">Acceptance does not prove:</p>
        <ul className="list-disc pl-5">{task.notProven.map((n) => <li key={n}>{n}</li>)}</ul>
      </details>

      {err && <p role="alert" className="text-[14px] text-danger">{err}</p>}
      <Button loading={busy} onClick={submit}>Submit for review</Button>
    </div>
  );
}
