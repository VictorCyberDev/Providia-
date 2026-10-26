import type { ReactNode } from "react";
import type { AssessmentResult, ServedItem } from "@/domain/learn/completion";
import { Inline } from "./Prose";
import { Chip, btn } from "./ui";

const LETTERS = ["A", "B", "C", "D"];

/** An open attempt: prompts and shuffled choices only. A plain form that posts to /api/learn/assessment; no key is present in this markup. */
export function AttemptForm({ slug, attemptId, items }: { slug: string; attemptId: string; items: ServedItem[] }) {
  return (
    <form method="post" action="/api/learn/assessment" className="flex flex-col gap-8">
      <input type="hidden" name="action" value="submit" />
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="attemptId" value={attemptId} />
      {items.map((it, n) => (
        <fieldset key={it.id} className="flex flex-col gap-2.5">
          <legend className="mb-1 text-[17px] font-semibold leading-[1.45] text-ink"><span className="text-ink-3">{n + 1} of {items.length}. </span><Inline text={it.prompt} /></legend>
          {it.choices.map((c, ci) => (
            <label key={ci} className="flex min-h-12 cursor-pointer items-start gap-3 rounded-md border border-line bg-bg px-3.5 py-3 text-[16px] leading-6 text-ink has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-focus">
              <input type="radio" name={`a_${it.id}`} value={ci} className="mt-1 size-4 shrink-0 accent-[var(--pv-accent)]" />
              <span><span className="font-semibold text-ink-3">{LETTERS[ci]}. </span><Inline text={c} /></span>
            </label>
          ))}
        </fieldset>
      ))}
      <div className="flex flex-col gap-3 border-t border-line pt-6">
        <p className="text-[14px] leading-5 text-ink-3">When you submit, your answers are scored on our server and the attempt is final: it cannot be edited afterwards. Unanswered questions count as wrong.</p>
        <p><button type="submit" className={btn.primary}>Submit for grading</button></p>
      </div>
    </form>
  );
}

/** A graded attempt: the score, per-skill result and, for every question, the answer and explanation (only revealed now, after grading). */
export function AttemptReview({ result, served, children }: { result: Extract<AssessmentResult, { ok: true }>; served: ServedItem[]; children?: ReactNode }) {
  const byId = new Map(served.map((s) => [s.id, s]));
  const pct = Math.round(result.score * 100);
  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="score" className="rounded-lg bg-surface p-5 shadow-1" role="status">
        <h2 id="score" className="text-[22px] font-bold tracking-[-0.02em] text-ink">{result.passed ? "You passed the assessment" : "Not passed this time"}</h2>
        <p className="mt-1 text-[17px] text-ink-2">{result.correct} of {result.total} correct ({pct}%). The pass mark is {Math.round(result.passMark * 100)}%.</p>
        <h3 className="mt-5 text-[16px] font-semibold text-ink">By skill</h3>
        <ul className="mt-2 flex flex-col gap-2">
          {result.skills.map((s) => (
            <li key={s.skill} className="flex flex-wrap items-center justify-between gap-2 text-[15px] text-ink-2">
              <span>{s.skill}: {s.correct} of {s.total} correct, {s.answered} answered</span>
              {result.passed ? (s.passed ? <Chip tone="accent">Recorded as assessed</Chip> : <Chip tone="warning">Not recorded: needs {Math.round(result.passMark * 100)}% on at least 2 answered questions</Chip>) : <Chip>No evidence recorded</Chip>}
            </li>
          ))}
        </ul>
        {children}
      </section>
      <section aria-labelledby="review" className="flex flex-col gap-6">
        <h2 id="review" className="text-[22px] font-bold tracking-[-0.02em] text-ink">Review every question</h2>
        <ol className="flex flex-col gap-6">
          {result.items.map((g, n) => {
            const it = byId.get(g.id);
            if (!it) return null;
            return (
              <li key={g.id} className="flex flex-col gap-2.5 rounded-lg bg-surface p-5 shadow-1">
                <p className="text-[17px] font-semibold leading-[1.45] text-ink"><span className="text-ink-3">{n + 1}. </span><Inline text={it.prompt} /></p>
                <ul className="flex flex-col gap-2">
                  {it.choices.map((c, ci) => {
                    const isAnswer = ci === g.correctShown;
                    const isChosen = ci === g.chosen;
                    return (
                      <li key={ci} className={`rounded-md border px-3.5 py-2.5 text-[16px] leading-6 ${isAnswer ? "border-accent bg-accent-soft text-ink" : isChosen ? "border-line bg-warning-soft text-ink" : "border-line bg-bg text-ink-2"}`}>
                        <span className="font-semibold text-ink-3">{LETTERS[ci]}. </span><Inline text={c} />
                        {isAnswer && <span className="ml-2 text-[13px] font-semibold text-accent-soft-ink">Correct answer{isChosen ? " (your answer)" : ""}</span>}
                        {isChosen && !isAnswer && <span className="ml-2 text-[13px] font-semibold text-warning">Your answer</span>}
                      </li>
                    );
                  })}
                </ul>
                {g.chosen === null && <p className="text-[14px] font-semibold text-warning">You left this blank.</p>}
                <p className="text-[15px] leading-6 text-ink-2"><Inline text={g.explanation} /></p>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
