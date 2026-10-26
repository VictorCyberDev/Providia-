import type { Metadata } from "next";
import Link from "next/link";
import { formatMinutes } from "@/domain/learn/progress";
import { PageHeader } from "@/components/ui/PageHeader";
import { BackendOff, Chip, Notice, ProgressBar, SignInPrompt, btn } from "@/components/learn/ui";
import { currentLearner, learnBackendReady } from "@/lib/learn/auth";
import { learnDeps } from "@/lib/learn/runtime";
import { courseStatus } from "@/lib/learn/service";
import { courseBySlug } from "@/lib/learn/source";

export const metadata: Metadata = { title: "My learning" };
export const dynamic = "force-dynamic";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export default async function MyLearning() {
  if (!learnBackendReady()) return <><PageHeader title="My learning" /><BackendOff /></>;
  const learner = await currentLearner();
  if (!learner) return <><PageHeader title="My learning" /><SignInPrompt next="/app/learn" /></>;

  const deps = learnDeps();
  let enrollments, certificates;
  try {
    [enrollments, certificates] = await Promise.all([deps.store.enrollments(learner.id), deps.store.certificates(learner.id)]);
  } catch {
    return <><PageHeader title="My learning" /><Notice title="Your learning is temporarily unavailable" tone="warning"><p>Your progress is safe. Try again in a moment.</p></Notice></>;
  }

  // Current-version enrolments get live progress. An enrolment on an older version is listed as such: progress on a version is never
  // silently carried onto a newer one, because completion always names the version it was earned on.
  const current = enrollments.flatMap((e) => { const c = courseBySlug(e.slug); return c && c.version === e.version ? [{ e, c }] : []; }).slice(0, 24);
  const older = enrollments.filter((e) => { const c = courseBySlug(e.slug); return c && c.version !== e.version; });
  const withStatus = await Promise.all(current.map(async ({ e, c }) => ({ e, c, s: await courseStatus(deps, learner.id, c).catch(() => null) })));
  const certified = new Set(certificates.filter((x) => x.status === "valid").map((x) => `${x.slug}@${x.version}`));
  const inProgress = withStatus.filter((x) => !certified.has(`${x.c.slug}@${x.c.version}`));

  return (
    <div className="flex flex-col gap-10">
      <PageHeader title="My learning" subtitle="Where you left off, your progress and your certificates. Everything here is recorded and scored on our server." action={<Link href="/learn" className={btn.secondary}>Browse courses</Link>} />

      <section aria-labelledby="continue" className="flex flex-col gap-4">
        <h2 id="continue" className="text-[22px] font-bold tracking-[-0.02em] text-ink">Courses in progress</h2>
        {inProgress.length === 0 ? (
          <div className="rounded-lg bg-surface p-6 shadow-1">
            <p className="text-[17px] font-semibold text-ink">You have no courses in progress</p>
            <p className="mt-1 text-[15px] leading-6 text-ink-3">Lessons are free to read. Start a course from the catalogue and your place is saved automatically.</p>
            <p className="mt-4"><Link href="/learn" className={btn.primary}>Find a course</Link></p>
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
                ) : <Notice title="Progress unavailable right now" tone="warning" />}
              </li>
            ))}
          </ul>
        )}
        {older.length > 0 && (
          <Notice title="Earlier versions">
            <p>You started {older.length === 1 ? "a course" : `${older.length} courses`} on an earlier version: {older.map((o) => `${courseBySlug(o.slug)?.title ?? o.slug} (v${o.version})`).join(", ")}. The course has since been updated to a new version. Your earlier progress and any certificate stay recorded against the version you earned them on, and the new version starts fresh.</p>
          </Notice>
        )}
      </section>

      <section aria-labelledby="certs" className="flex flex-col gap-4">
        <h2 id="certs" className="text-[22px] font-bold tracking-[-0.02em] text-ink">Certificates</h2>
        {certificates.length === 0 ? (
          <p className="text-[15px] leading-6 text-ink-3">You have no certificates yet. A certificate is issued when you complete every requirement of a course version.</p>
        ) : (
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
        )}
      </section>
    </div>
  );
}
