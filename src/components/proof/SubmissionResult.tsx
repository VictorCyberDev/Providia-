"use client";

import { useState } from "react";
import { CheckCircle2, CircleAlert, Clock3, XCircle } from "lucide-react";
import { Badge, type Tone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { masteryCall, statusText, type SubmissionViewData } from "./api";

const STATUS: Record<SubmissionViewData["status"], { label: string; tone: Tone; icon: typeof CheckCircle2; text: string }> = {
  accepted: { label: "Accepted", tone: "success", icon: CheckCircle2, text: "This work met the rubric and was recorded as evidence." },
  needs_revision: { label: "Needs revision", tone: "warning", icon: CircleAlert, text: "Not accepted yet. Fix what is listed below and submit a new revision." },
  pending_review: { label: "Waiting for a human reviewer", tone: "info", icon: Clock3, text: "Automatic checks cannot decide this on their own. A person will review it. Nothing is recorded until they do." },
  rejected: { label: "Not accepted", tone: "danger", icon: XCircle, text: "A reviewer did not accept this submission." },
  evaluating: { label: "Being evaluated", tone: "neutral", icon: Clock3, text: "Evaluation has not finished. Reload in a moment." },
};

export function SubmissionResult({ initial, retryHref }: { initial: SubmissionViewData; retryHref: string }) {
  const [s, setS] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const st = STATUS[s.status];
  const Icon = st.icon;

  async function requestReview() {
    setBusy(true);
    setErr(null);
    const r = await masteryCall<{ submission: SubmissionViewData }>(`/api/mastery/submissions/${s.id}/review-request`, { method: "POST", body: {} });
    setBusy(false);
    if (r.ok && r.data) setS(r.data.submission);
    else setErr(statusText(r.status, r.data));
  }

  return (
    <section className="space-y-5" aria-labelledby="result-title" data-testid="submission-result">
      <div className="rounded-lg bg-surface p-5 shadow-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={st.tone} icon={<Icon aria-hidden />}>{st.label}</Badge>
          <span className="text-[13px] text-ink-3">Revision {s.revisionNo}</span>
          {s.authority && <Badge tone="outline">{s.authority === "reviewer" ? "Accepted by a human reviewer" : "Accepted by rubric checks"}</Badge>}
        </div>
        <h2 id="result-title" className="mt-3 text-xl font-[650] text-ink">{s.title}</h2>
        <p className="mt-1 text-[15px] leading-6 text-ink-2">{st.text}</p>
        {s.score !== null && <p className="mt-2 text-[15px] text-ink-2">Rubric score: <strong>{Math.round(s.score * 100)}%</strong>. This is a score against Providia&apos;s rubric, not a grade from an employer or school.</p>}
      </div>

      {s.reasons.length > 0 && (
        <div className="rounded-lg bg-surface p-5 shadow-1">
          <h3 className="text-[15px] font-[650] text-ink">Why</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px] leading-6 text-ink-2">{s.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        </div>
      )}

      <div className="rounded-lg bg-surface p-5 shadow-1">
        <h3 className="text-[15px] font-[650] text-ink">Checks computed by Providia</h3>
        <ul className="mt-2 space-y-2">
          {s.checks.map((c) => (
            <li key={c.id} className="flex items-start gap-2 text-[15px] leading-6">
              {c.passed ? <CheckCircle2 aria-label="passed" className="mt-1 size-4 shrink-0 text-success" /> : <XCircle aria-label="failed" className="mt-1 size-4 shrink-0 text-danger" />}
              <span className="text-ink-2"><span className="text-ink">{c.label}</span>{!c.required && <span className="text-ink-3"> (does not block)</span>}{!c.passed && <span className="block text-[13px] text-ink-3">{c.detail}</span>}</span>
            </li>
          ))}
        </ul>
      </div>

      {s.judged.length > 0 && (
        <div className="rounded-lg bg-surface p-5 shadow-1">
          <h3 className="text-[15px] font-[650] text-ink">Judged criteria</h3>
          <p className="mt-1 text-[13px] leading-5 text-ink-3">Scored by a reviewer or by an automated evaluator whose score is only a proposal. An automated score alone never creates evidence.</p>
          <ul className="mt-3 space-y-3">
            {s.judged.map((j) => (
              <li key={j.id}>
                <p className="text-[15px] font-[600] text-ink">{j.label} {j.score !== null ? <span className="font-normal text-ink-3">· {Math.round(j.score * 100)}%</span> : <span className="font-normal text-ink-3">· not scored</span>}</p>
                <p className="text-[13px] leading-5 text-ink-3">{j.descriptor}</p>
                {j.feedback && <p className="mt-1 text-[14px] leading-5 text-ink-2">{j.feedback}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {s.reviewerNote && (
        <div className="rounded-lg bg-surface p-5 shadow-1">
          <h3 className="text-[15px] font-[650] text-ink">Reviewer note</h3>
          <p className="mt-1 whitespace-pre-wrap text-[15px] leading-6 text-ink-2">{s.reviewerNote}</p>
        </div>
      )}

      <div className="rounded-lg bg-surface-2 p-5">
        <h3 className="text-[15px] font-[650] text-ink">What this does not prove</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[14px] leading-5 text-ink-2">{s.notProven.map((n) => <li key={n}>{n}</li>)}</ul>
      </div>

      {err && <p role="alert" className="text-[14px] text-danger">{err}</p>}
      <div className="flex flex-wrap gap-3">
        {s.canResubmit && <Button href={retryHref}>Submit a revision</Button>}
        {s.canRequestReview && <Button variant="secondary" loading={busy} onClick={requestReview}>Ask a person to review this</Button>}
        <Button href="/app/proof" variant="ghost">Back to proof</Button>
      </div>
    </section>
  );
}
