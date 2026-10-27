import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { formatMinutes } from "@/domain/learn/progress";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/States";
import { BackendOff, Chip, Notice, ProgressBar, SignInPrompt, btn } from "@/components/learn/ui";
import { currentLearner, learnBackendReady } from "@/lib/learn/auth";
import { learnDeps } from "@/lib/learn/runtime";
import { courseStatus } from "@/lib/learn/service";
import { allSummaries, courseBySlug } from "@/lib/learn/source";

export const metadata: Metadata = { title: "My learning" };
export const dynamic = "force-dynamic";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/**
 * My learning. Each block loads on its own behind its own Suspense boundary and fails on its own, so one slow or failed read never hides the
 * rest of the page: the course suggestions need no database and are on screen immediately; "in progress" and "certificates" stream in behind
 * card-shaped placeholders; a failed block says so in one line with a retry and leaves everything else working.
 */
export default async function MyLearning() {
  if (!learnBackendReady()) return <><PageHeader title="My learning" /><BackendOff /></>;
  const learner = await currentLearner();
  if (!learner) return <><PageHeader title="My learning" /><SignInPrompt next="/app/learn" /></>;

  return (
    <div className="flex flex-col gap-10">
      <PageHeader title="My learning" subtitle="Where you left off, your progress and your certificates." action={<Link href="/learn" className={btn.secondary}>Browse all courses</Link>} />

      <section aria-labelledby="continue" className="flex flex-col gap-4">
        <h2 id="continue" className="text-[22px] font-bold tracking-[-0.02em] text-ink">Courses in progress</h2>
        <Suspense fallback={<BlockSkeleton label="Loading your courses" />}>
          <InProgress learnerId={learner.id} />
        </Suspense>
      </section>

      <Suggestions />

      <section aria-labelledby="certs" className="flex flex-col gap-4">
        <h2 id="certs" className="text-[22px] font-bold tracking-[-0.02em] text-ink">Certificates</h2>
        <Suspense fallback={<BlockSkeleton label="Loading your certificates" count={2} />}>
          <Certificates learnerId={learner.id} />
        </Suspense>
      </section>
    </div>
  );
}

function BlockSkeleton({ label, count = 2 }: { label: string; count?: number }) {
  return (
    <div role="status" aria-live="polite" className="grid gap-4 md:grid-cols-2">
      <span className="sr-only">{label}</span>
      {Array.from({ length: count }, (_, i) => <Skeleton key={i} className="h-40 rounded-lg" />)}
    </div>
  );
}

/** One line, one retry, nothing else on the page affected. */
function BlockProblem({ what }: { what: string }) {
  return (
    <Notice title={`${what} could not be loaded just now`} tone="warning">
      <p>Everything else here still works, and lessons can still be read. <Link href="/app/learn" className="font-semibold underline underline-offset-4">Try again</Link></p>
    </Notice>
  );
}

/** Starting points straight from the curriculum: no database, so they are always there. */
function Suggestions() {
  const all = allSummaries();
  const picks = (all.some((c) => c.level === "beginner") ? all.filter((c) => c.level === "beginner") : all).slice(0, 3);
  if (!picks.length) return null;
  return (
    <section aria-labelledby="start" className="flex flex-col gap-4">
      <h2 id="start" className="text-[22px] font-bold tracking-[-0.02em] text-ink">Good places to start</h2>
      <ul className="grid gap-4 md:grid-cols-3">
        {picks.map((c) => (
          <li key={c.slug} className="flex flex-col gap-2 rounded-lg bg-surface p-5 shadow-1">
            <h3 className="text-[17px] font-[680] leading-tight text-ink"><Link href={`/learn/${c.slug}`} className="hover:underline">{c.title}</Link></h3>
            <p className="line-clamp-3 text-[14px] leading-5 text-ink-3">{c.summary}</p>
            <p className="mt-auto pt-1 text-[13px] text-ink-3">{c.lessonCount} lessons · about {c.estimatedHours} h</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

async function InProgress({ learnerId }: { learnerId: string }) {
  const deps = learnDeps();
  let enrollments;
  let certificates;
  try {
    [enrollments, certificates] = await Promise.all([deps.store.enrollments(learnerId), deps.store.certificates(learnerId)]);
  } catch {
    return <BlockProblem what="Your courses" />;
  }
  // Current-version enrolments get live progress. An enrolment on an older version is listed as such: progress on a version is never
  // silently carried onto a newer one, because completion always names the version it was earned on.
  const current = enrollments.flatMap((e) => { const c = courseBySlug(e.slug); return c && c.version === e.version ? [{ e, c }] : []; }).slice(0, 24);
  const older = enrollments.filter((e) => { const c = courseBySlug(e.slug); return c && c.version !== e.version; });
  const withStatus = await Promise.all(current.map(async ({ e, c }) => ({ e, c, s: await courseStatus(deps, learnerId, c).catch(() => null) })));
  const certified = new Set(certificates.filter((x) => x.status === "valid").map((x) => `${x.slug}@${x.version}`));
  const inProgress = withStatus.filter((x) => !certified.has(`${x.c.slug}@${x.c.version}`));

  return (
    <>
      {inProgress.length === 0 ? (
        <div className="rounded-lg bg-surface p-6 shadow-1">
          <p className="text-[17px] font-semibold text-ink">You have no courses in progress</p>
          <p className="mt-1 text-[15px] leading-6 text-ink-3">Lessons are free to read. Start a course below and your place is saved automatically.</p>
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {inProgress.map(({ e, c, s }) => (
            <li key={c.slug} className="flex flex-col gap-3 rounded-lg bg-surface p-5 shadow-1">
              <h3 className="text-[18px] font-[680] leading-tight text-ink"><Link href={`/learn/${c.slug}`} className="hover:underline">{c.title}</Link></h3>
              <p className="text-[13px] text-ink-3">Version {c.version} · started {day(e.enrolledAt)}</p>
              {s ? (
                <>
                  <ProgressBar value={s.progress.percent} label={`${s.progress.lessonsPassed} of ${s.progress.lessonsTotal} lessons passed`} />
                  <p className="text-[14px] text-ink-2">{s.progress.lessonsPassed} of {s.progress.lessonsTotal} lessons passed · about {formatMinutes(s.progress.minutesRemaining)} left</p>
                  <p className="mt-auto flex flex-wrap gap-2.5">
                    {s.resume ? <Link href={`/learn/${c.slug}/${s.resume.id}`} className={btn.primary}>Continue: {s.resume.title}</Link> : <Link href={`/app/learn/${c.slug}/assessment`} className={btn.primary}>Take the assessment</Link>}
                    {s.completion.complete && <Link href={`/app/learn/${c.slug}/certificate`} className={btn.secondary}>Get my certificate</Link>}
                  </p>
                </>
              ) : (
                <p className="mt-auto"><Link href={`/learn/${c.slug}`} className={btn.primary}>Open the course</Link></p>
              )}
            </li>
          ))}
        </ul>
      )}
      {older.length > 0 && (
        <Notice title="Earlier versions">
          <p>You started {older.length === 1 ? "a course" : `${older.length} courses`} on an earlier version: {older.map((o) => `${courseBySlug(o.slug)?.title ?? o.slug} (v${o.version})`).join(", ")}. The course has since been updated. Your earlier progress and any certificate stay recorded against the version you earned them on, and the new version starts fresh.</p>
        </Notice>
      )}
    </>
  );
}

async function Certificates({ learnerId }: { learnerId: string }) {
  const deps = learnDeps();
  let certificates;
  try {
    certificates = await deps.store.certificates(learnerId);
  } catch {
    return <BlockProblem what="Your certificates" />;
  }
  if (certificates.length === 0) return <p className="text-[15px] leading-6 text-ink-3">You have no certificates yet. One is issued when you complete every requirement of a course version.</p>;
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {certificates.map((x) => (
        <li key={x.certificateId} className="flex flex-col gap-2 rounded-lg bg-surface p-5 shadow-1">
          <p className="flex items-center gap-2"><Chip tone={x.status === "valid" ? "accent" : "danger"}>{x.status === "valid" ? "Valid" : "Revoked"}</Chip><span className="font-mono text-[13px] text-ink-3">{x.certificateId}</span></p>
          <h3 className="text-[17px] font-semibold text-ink">{x.courseTitle}</h3>
          <p className="text-[13px] text-ink-3">Version {x.version} · completed {day(x.completedAt)}</p>
          <p className="mt-1"><Link href={`/app/learn/${x.slug}/certificate?v=${encodeURIComponent(x.version)}`} className={btn.quiet}>Open certificate</Link></p>
        </li>
      ))}
    </ul>
  );
}
