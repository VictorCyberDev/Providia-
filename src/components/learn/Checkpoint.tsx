import type { DisplayQuestion } from "@/domain/learn/progress";
import type { CheckpointQuestionView } from "@/lib/learn/service";
import { Notice, SignInPrompt, BackendOff, btn } from "./ui";
import { Inline } from "./Prose";

const LETTERS = ["A", "B", "C", "D"];

/**
 * The lesson's checkpoint. It receives questions and choices ONLY: the key never reaches the page markup. Results (which come from the
 * server after a submission) are passed in separately as `views` and follow the reveal policy of service.checkpointViews: the
 * explanation and answer of a question appear once the learner answered it correctly or the lesson is passed.
 *
 * It is a plain HTML form (works without JavaScript). Signed-out visitors see the questions read-only.
 */
export function Checkpoint({
  courseSlug,
  lessonId,
  questions,
  mode,
  next,
  views,
  passed,
  bestScore,
  attempts,
  problem,
  justSubmitted,
}: {
  courseSlug: string;
  lessonId: string;
  /** Questions and choices only (see checkpointForDisplay). */
  questions: DisplayQuestion[];
  mode: "off" | "signed-out" | "in" | "unavailable";
  next: string;
  views: CheckpointQuestionView[];
  passed: boolean;
  bestScore: number | null;
  attempts: number;
  problem?: string;
  justSubmitted: boolean;
}) {
  const answered = attempts > 0;
  const correctNow = views.filter((v) => v.correct).length;
  return (
    <section id="checkpoint" aria-labelledby="checkpoint-h" className="scroll-mt-20 rounded-lg bg-surface p-5 shadow-1 sm:p-6">
      <h2 id="checkpoint-h" className="text-[23px] font-[700] leading-[30px] tracking-[-0.02em] text-ink">Checkpoint</h2>
      <p className="mt-1.5 text-[15px] leading-6 text-ink-3">
        {questions.length} {questions.length === 1 ? "question" : "questions"}. Your answers are scored on our server. To pass this lesson, answer at least 60% correctly.
      </p>

      {mode === "off" && <div className="mt-4"><BackendOff /></div>}
      {mode === "unavailable" && <div className="mt-4"><Notice title="Your progress is temporarily unavailable" tone="warning"><p>You can still read everything. Try again in a moment.</p></Notice></div>}

      {mode === "in" && answered && (
        <div className="mt-4" role="status" aria-live="polite">
          {passed ? (
            <Notice title={`Checkpoint passed${bestScore !== null ? ` (best score ${Math.round(bestScore * 100)}%)` : ""}`} tone="accent"><p>This lesson is counted as complete. You can retake the questions at any time; your best score is kept.</p></Notice>
          ) : (
            <Notice title={justSubmitted ? `Not passed yet: ${correctNow} of ${views.length} correct` : `Not passed yet (${attempts} ${attempts === 1 ? "attempt" : "attempts"})`} tone="warning"><p>Reread the sections above, then try again. We show an explanation for each question you get right, and all of them once you pass.</p></Notice>
          )}
        </div>
      )}
      {typeof problem === "string" && (
        <div className="mt-4"><Notice title="That did not go through" tone="warning"><p>{problem}</p></Notice></div>
      )}

      {mode === "in" ? (
        <form method="post" action="/api/learn/progress" className="mt-5 flex flex-col gap-6">
          <input type="hidden" name="action" value="checkpoint" />
          <input type="hidden" name="slug" value={courseSlug} />
          <input type="hidden" name="lessonId" value={lessonId} />
          {questions.map((q, i) => {
            const v = views[i];
            return (
              <fieldset key={i} className="flex flex-col gap-2.5">
                <legend className="mb-1 text-[17px] font-semibold leading-[1.45] text-ink"><span className="text-ink-3">{i + 1}. </span><Inline text={q.question} /></legend>
                {q.choices.map((c, ci) => (
                  <label key={ci} className="flex min-h-12 cursor-pointer items-start gap-3 rounded-md border border-line bg-bg px-3.5 py-3 text-[16px] leading-6 text-ink has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-focus">
                    <input type="radio" name={`q${i}`} value={ci} defaultChecked={!!v && v.chosen === ci && v.correct} className="mt-1 size-4 shrink-0 accent-[var(--pv-accent)]" />
                    <span><span className="font-semibold text-ink-3">{LETTERS[ci]}. </span><Inline text={c} /></span>
                  </label>
                ))}
                {v && answered && (
                  <div className={`rounded-md px-3.5 py-3 text-[15px] leading-6 ${v.correct ? "bg-accent-soft text-ink" : "bg-warning-soft text-ink"}`}>
                    <p className="font-semibold">{v.correct ? "Correct" : "Not yet"}</p>
                    {v.explanation !== undefined && v.answer !== undefined ? <p className="mt-1 text-ink-2"><span className="font-semibold">Answer {LETTERS[v.answer]}.</span> <Inline text={v.explanation} /></p> : !v.correct ? <p className="mt-1 text-ink-2">Think again about the part of the lesson this question tests.</p> : null}
                  </div>
                )}
              </fieldset>
            );
          })}
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className={btn.primary}>{answered ? "Check my answers again" : "Check my answers"}</button>
            <p className="text-[14px] text-ink-3">Unanswered questions count as wrong.</p>
          </div>
        </form>
      ) : (
        <>
          <ol className="mt-5 flex flex-col gap-6">
            {questions.map((q, i) => (
              <li key={i} className="flex flex-col gap-2.5">
                <p className="text-[17px] font-semibold leading-[1.45] text-ink"><span className="text-ink-3">{i + 1}. </span><Inline text={q.question} /></p>
                <ul className="flex flex-col gap-2">{q.choices.map((c, ci) => <li key={ci} className="rounded-md border border-line bg-bg px-3.5 py-3 text-[16px] leading-6 text-ink-2"><span className="font-semibold text-ink-3">{LETTERS[ci]}. </span><Inline text={c} /></li>)}</ul>
              </li>
            ))}
          </ol>
          {mode === "signed-out" && <div className="mt-5"><SignInPrompt next={next}>Create an account to answer these, have them scored on our server and keep your progress.</SignInPrompt></div>}
        </>
      )}
    </section>
  );
}
