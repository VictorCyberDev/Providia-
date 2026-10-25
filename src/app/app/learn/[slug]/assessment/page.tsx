import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { levelLabel } from "@/domain/career/evidence";
import { skillState } from "@/domain/career/evidence";
import { MAX_ASSESSMENT_ATTEMPTS_PER_DAY, serveItems } from "@/domain/learn/completion";
import { PageHeader } from "@/components/ui/PageHeader";
import { AttemptForm, AttemptReview } from "@/components/learn/Assessment";
import { LecturerPanel } from "@/components/learn/LecturerPanel";
import { BackendOff, Chip, Notice, PROBLEM_COPY, SignInPrompt, btn } from "@/components/learn/ui";
import { loadEvidence } from "@/lib/career/evidence-server";
import { currentLearner, learnBackendReady } from "@/lib/learn/auth";
import { skillName } from "@/lib/learn/labels";
import { learnDeps } from "@/lib/learn/runtime";
import { attemptsLeftToday, courseStatus, openAttemptItems, reviewAttempt } from "@/lib/learn/service";
import { courseBySlug } from "@/lib/learn/source";

export const metadata: Metadata = { title: "Course assessment" };
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";

export default async function AssessmentPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const course = courseBySlug(slug);
  if (!course) notFound();
  const sp = await searchParams;
  const title = `${course.title}: assessment`;
  const back = <Link href={`/learn/${course.slug}`} className="text-[14px] text-ink-3 hover:text-ink">{course.title}</Link>;

  if (!learnBackendReady()) return <><PageHeader eyebrow={back} title="Course assessment" /><BackendOff /></>;
  const learner = await currentLearner();
  if (!learner) return <><PageHeader eyebrow={back} title="Course assessment" /><SignInPrompt next={`/app/learn/${course.slug}/assessment`}>The assessment is scored on our server, so it needs an account.</SignInPrompt></>;

  const deps = learnDeps();
  const attemptParam = typeof sp.attempt === "string" ? sp.attempt : null;
  let status, open;
  try {
    [status, open] = await Promise.all([courseStatus(deps, learner.id, course), openAttemptItems(deps, learner.id, course)]);
  } catch {
    return <><PageHeader eyebrow={back} title={title} /><Notice title="The assessment is temporarily unavailable" tone="warning"><p>Your progress is safe. Try again in a moment.</p></Notice></>;
  }
  const problem = typeof sp.problem === "string" ? PROBLEM_COPY[sp.problem] : undefined;

  // A graded attempt, rebuilt from the stored per-item answers and the course key (the key is only used now that grading is done).
  if (attemptParam && /^[0-9a-f-]{36}$/i.test(attemptParam)) {
    const attempt = await deps.store.attempt(learner.id, attemptParam).catch(() => null);
    const review = attempt ? reviewAttempt(course, attempt) : null;
    if (attempt && review) {
      let levels: Array<{ skill: string; level: string }> = [];
      try {
        const ev = await loadEvidence(learner.id);
        levels = course.skills.map((s) => ({ skill: s.skill, level: levelLabel(skillState(s.skill, ev).level) }));
      } catch { /* the ledger is a convenience view here */ }
      return (
        <div className="flex flex-col gap-8">
          <PageHeader eyebrow={back} title="Assessment result" subtitle={`Version ${course.version} · submitted ${attempt.submittedAt ? when(attempt.submittedAt) : ""}`} />
          <AttemptReview result={review} served={serveItems(course, attempt.seed, attempt.itemIds)}>
            {levels.length > 0 && (
              <>
                <h3 className="mt-5 text-[16px] font-semibold text-ink">Your evidence for this course&apos;s skills</h3>
                <ul className="mt-2 grid gap-1.5 text-[15px] text-ink-2 sm:grid-cols-2">{levels.map((l) => <li key={l.skill} className="flex justify-between gap-3"><span>{skillName(l.skill)}</span><span className="font-semibold text-ink">{l.level}</span></li>)}</ul>
              </>
            )}
          </AttemptReview>
          <section className="flex flex-col gap-3 rounded-lg bg-surface p-5 shadow-1">
            <h2 className="text-[19px] font-[680] text-ink">Where this leaves you</h2>
            <ul className="flex flex-col gap-1.5 text-[15px] text-ink-2">{status.completion.requirements.map((r) => <li key={r.key}><span aria-hidden>{r.met ? "✓" : "○"}</span> <span className="sr-only">{r.met ? "Met: " : "Not met: "}</span>{r.label} <span className="text-ink-3">· {r.detail}</span></li>)}</ul>
            <p className="flex flex-wrap gap-3">
              {status.completion.complete ? <Link href={`/app/learn/${course.slug}/certificate`} className={btn.primary}>Get my certificate</Link> : status.resume ? <Link href={`/learn/${course.slug}/${status.resume.id}`} className={btn.primary}>Continue lessons</Link> : null}
              <Link href={`/app/learn/${course.slug}/assessment`} className={btn.secondary}>Back to the assessment page</Link>
            </p>
          </section>
        </div>
      );
    }
  }

  const left = attemptsLeftToday(status.attempts);
  const graded = status.attempts.filter((a) => a.status === "graded");
  return (
    <div className="flex flex-col gap-8">
      <PageHeader eyebrow={back} title="Course assessment" subtitle={`${course.title} · version ${course.version}`} />
      {problem && <Notice title="That did not go through" tone="warning"><p>{problem}</p></Notice>}

      <section aria-labelledby="rules" className="flex flex-col gap-3 rounded-lg bg-surface p-5 shadow-1">
        <h2 id="rules" className="text-[19px] font-[680] text-ink">How it works</h2>
        <ul className="list-disc space-y-1.5 pl-6 text-[16px] leading-6 text-ink-2">
          <li>{course.assessment.items.length} multiple-choice questions. You need {Math.round(course.assessment.passMark * 100)}% overall.</li>
          <li>Scored on our server. Answers and explanations appear only after you submit.</li>
          <li>Choice order is shuffled for each attempt. A graded attempt is final.</li>
          <li>Up to {MAX_ASSESSMENT_ATTEMPTS_PER_DAY} attempts in 24 hours. You have {left} left.</li>
          <li>A skill is recorded as assessed only when you answered at least 2 of its questions and reached the pass mark on them.</li>
        </ul>
        {!status.progress.allLessonsPassed && <Notice title="You have not passed every lesson yet" tone="warning"><p>You can attempt the assessment now, but completing the course needs every lesson checkpoint passed as well ({status.progress.lessonsPassed} of {status.progress.lessonsTotal} so far).</p></Notice>}
      </section>

      {open ? (
        <section aria-labelledby="attempt" className="flex flex-col gap-6">
          <h2 id="attempt" className="text-[22px] font-bold tracking-[-0.02em] text-ink">Your open attempt <span className="text-[14px] font-normal text-ink-3">started {when(open.startedAt)}</span></h2>
          <AttemptForm slug={course.slug} attemptId={open.attemptId} items={open.items} />
        </section>
      ) : (
        <form method="post" action="/api/learn/assessment" className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="action" value="start" />
          <input type="hidden" name="slug" value={course.slug} />
          <button type="submit" className={btn.primary} disabled={left === 0}>Start an attempt</button>
          {left === 0 && <p className="text-[14px] text-ink-3">You have used all {MAX_ASSESSMENT_ATTEMPTS_PER_DAY} attempts for the last 24 hours. Try again later.</p>}
        </form>
      )}

      {/* The lecturer is present only to say it is unavailable during an attempt: surface="assessment" sends nothing (and the server blocks a live attempt on every surface). */}
      <LecturerPanel courseSlug={course.slug} lessonId={course.modules[0]!.lessons[0]!.id} surface="assessment" />

      {graded.length > 0 && (
        <section aria-labelledby="history" className="flex flex-col gap-3">
          <h2 id="history" className="text-[19px] font-[680] text-ink">Your graded attempts</h2>
          <ul className="flex flex-col gap-2">
            {graded.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-surface px-4 py-3 shadow-1">
                <span className="text-[15px] text-ink-2">{a.submittedAt ? when(a.submittedAt) : ""} · version {a.version} · {a.correct} of {a.total} ({a.score !== null ? Math.round(a.score * 100) : 0}%)</span>
                <span className="flex items-center gap-3">{a.passed ? <Chip tone="accent">Passed</Chip> : <Chip>Not passed</Chip>}<Link href={`/app/learn/${course.slug}/assessment?attempt=${a.id}`} className="text-[14px] font-semibold text-accent-soft-ink underline underline-offset-2">Review</Link></span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
