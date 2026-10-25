"use client";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { useOnline } from "@/lib/useOnline";
import type { CheckpointAttempt, LecturerMode, LecturerResponse, Surface } from "@/domain/lecturer/types";

/**
 * The AI Lecturer panel. Self-contained client component: give it a course and lesson, it talks to /api/learn/lecturer.
 * It teaches; it never records progress, results or certificates (the lesson page and assessment do that).
 * - Inline card on wide screens, bottom sheet on phones when open.
 * - Labelled region, focus moves to the question box on open and back to the toggle on close (Esc closes),
 *   responses are announced through an aria-live region, everything is keyboard operable.
 * - Offline or AI unavailable: shows the lesson's own recap/misconception/worked example (passed in as `offlineHelp`) and says so.
 * - On the assessment surface it shows an integrity notice and sends no content questions.
 */
export interface LecturerOfflineHelp {
  recap: string;
  misconception?: { belief: string; correction: string };
  workedExample?: { title: string; steps: string[] };
}

export interface LecturerPanelProps {
  courseSlug: string;
  lessonId: string;
  surface?: Surface;
  goalRoleId?: string | null;
  /** Checkpoint answers the learner has given on this lesson page (optional; lets the lecturer explain a wrong answer). */
  checkpointAttempts?: CheckpointAttempt[];
  offlineHelp?: LecturerOfflineHelp;
  className?: string;
}

const ACTIONS: Array<{ mode: LecturerMode | "auto"; label: string }> = [
  { mode: "explain-differently", label: "Explain differently" },
  { mode: "simplify", label: "Simplify" },
  { mode: "go-deeper", label: "Go deeper" },
  { mode: "another-example", label: "Another example" },
  { mode: "socratic", label: "Guide me with questions" },
  { mode: "quiz-me", label: "Quiz me" },
  { mode: "check-understanding", label: "Check my understanding" },
  { mode: "hint", label: "Give me a hint" },
  { mode: "explain-incorrect", label: "Explain my wrong answer" },
  { mode: "connect-career", label: "Connect to my career goal" },
  { mode: "recommend-revision", label: "What should I revise?" },
  { mode: "auto", label: "Suggest what's best" },
];

const REASONS: Record<string, string> = {
  "signed-out": "Sign in to talk to the lecturer.",
  "slow-down": "You're asking quickly. Wait a few seconds and try again.",
  "too-large": "That message is too long.",
  "bad-request": "That request could not be understood.",
  "not-found": "This lesson is not available to the lecturer.",
};

type Turn = { id: number; ask: string; res: LecturerResponse };

export function LecturerPanel({ courseSlug, lessonId, surface = "lesson", goalRoleId = null, checkpointAttempts = [], offlineHelp, className }: LecturerPanelProps) {
  const online = useOnline();
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [hintLevel, setHintLevel] = useState(1);
  const [checks, setChecks] = useState<Record<string, { correct: boolean; explanation: string }>>({});
  const toggle = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const next = useRef(1);
  const assessment = surface === "assessment";

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  const close = useCallback(() => {
    setOpen(false);
    toggle.current?.focus();
  }, []);

  const token = async () => {
    const sb = supabase();
    const { data } = sb ? await sb.auth.getSession() : { data: { session: null } };
    return data.session?.access_token ?? null;
  };

  async function post(payload: Record<string, unknown>): Promise<{ status: number; data: unknown } | null> {
    const t = await token();
    if (!t) return { status: 401, data: { reason: "signed-out" } };
    const res = await fetch("/api/learn/lecturer", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` }, body: JSON.stringify({ courseSlug, lessonId, surface, goalRoleId, checkpointAttempts, ...payload }) }).catch(() => null);
    if (!res) return null;
    return { status: res.status, data: await res.json().catch(() => null) };
  }

  async function ask(mode: LecturerMode | "auto", label: string) {
    if (busy || assessment) return;
    setBusy(true);
    setError(null);
    const message = text.trim();
    const level = mode === "hint" ? Math.min(hintLevel, 3) : undefined;
    const r = await post({ action: "ask", mode, message, hintLevel: level });
    setBusy(false);
    if (!r) {
      setError(online ? "The lecturer could not be reached. The lesson's own help is shown below." : "You're offline. The lesson's own help is shown below.");
      return;
    }
    if (r.status !== 200 || !r.data) {
      setError(REASONS[(r.data as { reason?: string } | null)?.reason ?? ""] ?? "The lecturer is busy. Try again in a moment.");
      return;
    }
    if (mode === "hint") setHintLevel((n) => Math.min(n + 1, 3));
    setTurns((t) => [...t.slice(-5), { id: next.current++, ask: message ? `${label}: ${message}` : label, res: r.data as LecturerResponse }]);
    setText("");
  }

  async function check(turn: number, index: number, selected: number) {
    const r = await post({ action: "check", checkpointAnswer: { index, selected } });
    if (r?.status === 200) setChecks((c) => ({ ...c, [`${turn}:${index}`]: r.data as { correct: boolean; explanation: string } }));
  }

  const showOffline = (!online || error?.includes("lesson's own help")) && offlineHelp;

  return (
    <section aria-label="AI Lecturer" className={className}>
      <button ref={toggle} type="button" onClick={() => (open ? close() : setOpen(true))} aria-expanded={open} aria-controls={`${uid}-panel`} className="inline-flex h-11 items-center gap-2 rounded-[14px] bg-accent-soft px-5 text-[15px] font-semibold text-accent-soft-ink">
        {open ? "Close the lecturer" : "Ask the lecturer"}
      </button>
      {open && (
        <div
          id={`${uid}-panel`}
          role="group"
          aria-labelledby={`${uid}-title`}
          onKeyDown={(e) => e.key === "Escape" && close()}
          className="fixed inset-x-0 bottom-0 z-40 flex max-h-[85dvh] flex-col gap-3 overflow-y-auto rounded-t-2xl border border-line bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-lg md:static md:mt-3 md:max-h-none md:rounded-2xl"
        >
          <h2 id={`${uid}-title`} className="text-[17px] font-semibold text-ink">
            Lecturer
          </h2>
          <p className="text-[13px] text-ink-2">Teaches from this lesson and your real progress. It cannot record progress, change results or issue certificates.</p>

          {assessment ? (
            <p role="status" className="rounded-lg bg-gold-soft p-3 text-[14px] text-ink">
              This is a graded assessment, so the lecturer can&apos;t explain or hint at its questions. It will be available again after the attempt.
            </p>
          ) : (
            <>
              {!online && (
                <p role="status" className="rounded-lg bg-surface-2 p-3 text-[14px] text-ink-2">
                  You&apos;re offline. AI help needs a connection; the lesson&apos;s own help is shown below.
                </p>
              )}
              <label htmlFor={`${uid}-q`} className="text-[14px] font-medium text-ink">
                Your question (optional)
              </label>
              <textarea ref={input} id={`${uid}-q`} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={2} disabled={busy} className="w-full rounded-lg border border-line bg-bg p-3 text-[16px] text-ink" />
              <div role="group" aria-label="How should the lecturer help?" className="flex flex-wrap gap-2">
                {ACTIONS.map((a) => (
                  <button key={a.mode} type="button" disabled={busy || !online} onClick={() => ask(a.mode, a.label)} className="min-h-11 rounded-full border border-line bg-surface px-4 text-[14px] font-medium text-ink disabled:opacity-40">
                    {a.label}
                  </button>
                ))}
              </div>
            </>
          )}

          {error && (
            <p role="alert" className="text-[14px] text-danger">
              {error}
            </p>
          )}
          <div aria-live="polite" aria-busy={busy} className="flex flex-col gap-4">
            {busy && <p className="text-[14px] text-ink-2">Thinking…</p>}
            {turns.map((t) => (
              <article key={t.id} className="flex flex-col gap-2 border-t border-line pt-3">
                <p className="text-[13px] text-ink-3">You: {t.ask}</p>
                {t.res.degraded && t.res.degradedReason !== "assessment-integrity" && (
                  <p className="text-[13px] font-medium text-ink-2">
                    {t.res.degradedReason === "daily-limit" ? "Today's AI allowance is used up, so this comes straight from the lesson." : "AI help isn't available right now, so this comes straight from the lesson."}
                  </p>
                )}
                <p className="whitespace-pre-line text-[16px] leading-relaxed text-ink">{t.res.message}</p>
                {t.res.hints && (
                  <ol className="list-decimal space-y-1 pl-5 text-[15px] text-ink">
                    {t.res.hints.map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ol>
                )}
                {t.res.quiz?.map((q, qi) => (
                  <fieldset key={qi} className="rounded-lg border border-line p-3">
                    <legend className="px-1 text-[15px] font-medium text-ink">{q.question}</legend>
                    {q.choices?.map((c, ci) => (
                      <button key={ci} type="button" disabled={q.checkpointIndex === undefined} onClick={() => q.checkpointIndex !== undefined && check(t.id, q.checkpointIndex, ci)} className="mt-1 block min-h-11 w-full rounded-md bg-surface-2 px-3 text-left text-[15px] text-ink disabled:opacity-100">
                        {c}
                      </button>
                    ))}
                    {q.checkpointIndex !== undefined && checks[`${t.id}:${q.checkpointIndex}`] && (
                      <p className="mt-2 text-[14px] text-ink">
                        <strong>{checks[`${t.id}:${q.checkpointIndex}`].correct ? "Correct. " : "Not quite. "}</strong>
                        {checks[`${t.id}:${q.checkpointIndex}`].explanation}
                      </p>
                    )}
                    {q.checkpointIndex === undefined && <p className="mt-1 text-[13px] text-ink-3">Practice only. Think it through, then ask me to check your reasoning.</p>}
                  </fieldset>
                ))}
                {t.res.followUps && (
                  <div className="flex flex-wrap gap-2">
                    {t.res.followUps.map((f, i) => (
                      <button key={i} type="button" disabled={busy || !online} onClick={() => { setText(f); input.current?.focus(); }} className="min-h-11 rounded-full bg-accent-soft px-4 text-[14px] text-accent-soft-ink">
                        {f}
                      </button>
                    ))}
                  </div>
                )}
                {t.res.plan.reasons.length > 0 && (
                  <details className="text-[13px] text-ink-2">
                    <summary className="min-h-11 cursor-pointer py-3">Why this help?</summary>
                    <ul className="list-disc space-y-1 pl-5">
                      {t.res.plan.reasons.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </article>
            ))}
          </div>

          {showOffline && !assessment && offlineHelp && (
            <div className="rounded-lg bg-surface-2 p-3 text-[15px] text-ink">
              <p className="font-medium">From the lesson</p>
              {offlineHelp.misconception && (
                <p className="mt-1">
                  A common mix-up: &ldquo;{offlineHelp.misconception.belief}&rdquo; {offlineHelp.misconception.correction}
                </p>
              )}
              {offlineHelp.workedExample && (
                <div className="mt-1">
                  <p>{offlineHelp.workedExample.title}</p>
                  <ol className="list-decimal pl-5">
                    {offlineHelp.workedExample.steps.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ol>
                </div>
              )}
              <p className="mt-1">Recap: {offlineHelp.recap}</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
