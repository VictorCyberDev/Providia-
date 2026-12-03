import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { levelLabel } from "@/domain/career/evidence";
import type { Level } from "@/domain/career/types";
import { CERTIFICATE_NOT_CLAIMED, MIN_ITEMS_PER_SKILL, MAX_ASSESSMENT_ATTEMPTS_PER_DAY } from "@/domain/learn/completion";
import { flattenLessons, formatMinutes } from "@/domain/learn/progress";
import { Prose } from "@/components/learn/Prose";
import { CourseJourney } from "@/components/learn/CourseJourney";
import { CourseTopicVisual } from "@/components/learn/CourseTopicVisual";
import { BackendOff, Chip, Notice, PROBLEM_COPY, ProgressBar, SignInPrompt, btn } from "@/components/learn/ui";
import { JsonLd } from "@/components/web/JsonLd";
import { SITE_URL } from "@/lib/config";
import { levelLabelOf, schoolLabel } from "@/lib/learn/catalogue";
import { roleName, skillName } from "@/lib/learn/labels";
import { viewerFor } from "@/lib/learn/page-data";
import { allSummaries, courseBySlug } from "@/lib/learn/source";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = courseBySlug((await params).slug);
  if (!c) return { title: "Course not found" };
  return {
    title: `${c.title}: lessons, assessment and project | Providia Learn`,
    description: c.summary.length > 158 ? `${c.summary.slice(0, 157).replace(/\s+\S*$/, "")}…` : c.summary,
    alternates: { canonical: `/learn/${c.slug}` },
  };
}

const iso = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const h2 = "text-[23px] font-[700] leading-[30px] tracking-[-0.02em] text-ink";

export default async function CoursePage({ params, searchParams }: Props) {
  const { slug } = await params;
  const course = courseBySlug(slug);
  if (!course) notFound();
  const problem = (await searchParams).problem;
  const viewer = await viewerFor(course);
  const lessons = flattenLessons(course);
  const first = lessons[0]!;
  const minutes = lessons.reduce((n, l) => n + l.minutes, 0);
  const titles = new Map(allSummaries().map((s) => [s.slug, s.title]));
  const status = viewer.kind === "in" ? viewer.status : null;
  const url = `${SITE_URL}/learn/${course.slug}`;
  const next = `/learn/${course.slug}`;

  return (
    <article className="mx-auto max-w-[900px] px-5 pb-20 pt-6 lg:pt-12">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Course",
              "@id": `${url}#course`,
              name: course.title,
              description: course.summary,
              url,
              version: course.version,
              provider: { "@type": "Organization", name: "Providia", url: SITE_URL },
              educationalLevel: levelLabelOf(course.level),
              // The same figure the page shows ("about N h in total"), not a rounded one.
              timeRequired: `PT${course.estimatedHours}H`,
              teaches: course.skills.map((s) => skillName(s.skill)),
              dateModified: course.lastReviewed,
            },
            { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Learn", item: `${SITE_URL}/learn` }, { "@type": "ListItem", position: 2, name: course.title, item: url }] },
          ],
        }}
      />
      <nav aria-label="Breadcrumb" className="mb-3 text-[14px] text-ink-3"><Link href="/learn" className="hover:text-ink">Learn</Link></nav>

      <header className="mb-8 flex flex-col gap-4 rounded-xl border border-line bg-accent-soft px-5 py-6 sm:px-8 sm:py-8">
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone="accent">{schoolLabel(course.school)}</Chip>
          <Chip>{levelLabelOf(course.level)}</Chip>
          <Chip>{course.cluster}</Chip>
        </div>
        <h1 className="text-[32px] font-[740] leading-[38px] tracking-[-0.03em] lg:text-[44px] lg:leading-[50px]">{course.title}</h1>
        <p className="text-[18px] leading-[27px] text-ink-2">{course.summary}</p>
        <p className="text-[14px] text-ink-3">{lessons.length} lessons in {course.modules.length} modules · about {formatMinutes(minutes)} of lessons, about {course.estimatedHours} h in total · Version {course.version} · Content reviewed {iso(course.lastReviewed)}</p>
      </header>

      {typeof problem === "string" && PROBLEM_COPY[problem] && <div className="mb-6"><Notice title="That did not go through" tone="warning"><p>{PROBLEM_COPY[problem]}</p></Notice></div>}

      <section aria-labelledby="start" className="mb-10 flex flex-col gap-4 rounded-lg bg-surface p-5 shadow-1">
        <h2 id="start" className="text-[19px] font-[680] text-ink">{viewer.kind === "in" && status?.enrolled ? "Your progress" : "Start this course"}</h2>
        {viewer.kind === "off" && <BackendOff />}
        {viewer.kind === "signed-out" && <SignInPrompt next={next} />}
        {viewer.kind === "in" && !status && <Notice title="Your progress is temporarily unavailable" tone="warning"><p>Lessons are still readable. Try again in a moment.</p></Notice>}
        {status?.enrolled && (
          <>
            <ProgressBar value={status.progress.percent} label={`${status.progress.lessonsPassed} of ${status.progress.lessonsTotal} lessons passed`} />
            <p className="text-[15px] text-ink-2">{status.progress.lessonsPassed} of {status.progress.lessonsTotal} lessons passed · about {formatMinutes(status.progress.minutesRemaining)} left{status.bestAssessmentScore !== null && <> · best assessment score {Math.round(status.bestAssessmentScore * 100)}%</>}</p>
            <ul className="flex flex-col gap-1.5 text-[15px] text-ink-2">{status.completion.requirements.map((r) => <li key={r.key}><span aria-hidden>{r.met ? "✓" : "○"}</span> <span className="sr-only">{r.met ? "Met: " : "Not met: "}</span>{r.label} <span className="text-ink-3">· {r.detail}</span></li>)}</ul>
          </>
        )}
        <div className="flex flex-wrap gap-3">
          {viewer.kind === "in" && status && !status.enrolled && (
            <form method="post" action="/api/learn/progress">
              <input type="hidden" name="action" value="enroll" />
              <input type="hidden" name="slug" value={course.slug} />
              <button type="submit" className={btn.primary}>Start the course</button>
            </form>
          )}
          {status?.enrolled && status.resume && <Link href={`/learn/${course.slug}/${status.resume.id}`} className={btn.primary}>Continue: {status.resume.title}</Link>}
          {status?.enrolled && !status.resume && <Link href={`/app/learn/${course.slug}/assessment`} className={btn.primary}>Take the assessment</Link>}
          {status?.certificate && <Link href={`/app/learn/${course.slug}/certificate`} className={btn.secondary}>View my certificate</Link>}
          {!(status?.enrolled) && <Link href={`/learn/${course.slug}/${first.id}`} className={viewer.kind === "in" ? btn.secondary : btn.primary}>Read lesson 1 free</Link>}
          {viewer.kind === "in" && status?.enrolled && status.progress.allLessonsPassed && status.resume === null && !status.certificate && <Link href={`/app/learn/${course.slug}/certificate`} className={btn.secondary}>Certificate status</Link>}
        </div>
      </section>

      <div className="mb-10">
        <CourseJourney
          course={course}
          lessonsPassed={status?.progress.allLessonsPassed === true}
          assessmentPassed={typeof status?.bestAssessmentScore === "number" && status.bestAssessmentScore >= course.assessment.passMark}
          projectAccepted={status?.projectAccepted === true}
        />
      </div>

      <CourseTopicVisual slug={course.slug} />

      <div className="flex flex-col gap-12">
        <section aria-labelledby="outcomes" className="flex flex-col gap-4">
          <h2 id="outcomes" className={h2}>What you will be able to do</h2>
          <p className="text-[17px] leading-[27px] text-ink-2">{course.learnerOutcome}</p>
          <ul className="list-disc space-y-2 pl-6 text-[17px] leading-[26px] text-ink-2">{course.objectives.map((o) => <li key={o}>{o}</li>)}</ul>
        </section>

        <section aria-labelledby="audience" className="flex flex-col gap-4">
          <h2 id="audience" className={h2}>Who it is for</h2>
          <p className="text-[17px] leading-[27px] text-ink-2">{course.audience}</p>
          <h3 className="text-[17px] font-semibold text-ink">Before you start</h3>
          <p className="text-[17px] leading-[27px] text-ink-2">{course.prerequisiteKnowledge}</p>
          {course.prerequisites.length > 0 && (
            <>
              <h3 className="text-[17px] font-semibold text-ink">Recommended earlier courses</h3>
              <ul className="list-disc space-y-1.5 pl-6 text-[17px] text-ink-2">{course.prerequisites.map((p) => <li key={p}>{titles.has(p) ? <Link href={`/learn/${p}`} className="text-accent-soft-ink underline underline-offset-2">{titles.get(p)}</Link> : p.replace(/-/g, " ")}</li>)}</ul>
            </>
          )}
        </section>

        <section aria-labelledby="curriculum" className="flex flex-col gap-5">
          <h2 id="curriculum" className={h2}>Curriculum</h2>
          <ol className="flex flex-col gap-5">
            {course.modules.map((m, mi) => (
              <li key={m.id} className="rounded-lg bg-surface p-5 shadow-1">
                <h3 className="text-[19px] font-[680] leading-[1.3] text-ink">Module {mi + 1}. {m.title}</h3>
                <p className="mt-1.5 text-[15px] leading-6 text-ink-2">{m.summary}</p>
                <ol className="mt-4 flex flex-col">
                  {m.lessons.map((l) => {
                    const st = status?.progress.states[l.id];
                    return (
                      <li key={l.id} className="border-t border-line first:border-t-0">
                        <Link href={`/learn/${course.slug}/${l.id}`} className="flex min-h-12 items-center justify-between gap-3 py-2.5 text-[16px] text-ink hover:underline">
                          <span>{l.title}</span>
                          <span className="flex shrink-0 items-center gap-2 text-[13px] text-ink-3">
                            {st === "passed" && <Chip tone="accent">Passed</Chip>}
                            {st === "attempted" && <Chip tone="warning">In progress</Chip>}
                            {l.minutes} min
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ol>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="skills" className="flex flex-col gap-4">
          <h2 id="skills" className={h2}>Skills and roles</h2>
          <p className="text-[15px] leading-6 text-ink-3">What the course teaches, and the highest evidence level it can contribute. Course activity alone never counts as proof of a skill; assessed and demonstrated levels need a scored assessment or an accepted project.</p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {course.skills.map((s) => (
              <li key={s.skill} className="rounded-md bg-surface px-4 py-3 shadow-1">
                <p className="text-[16px] font-semibold text-ink">{skillName(s.skill)}</p>
                <p className="text-[13px] text-ink-3">Up to: {levelLabel(s.upTo as Level)}</p>
              </li>
            ))}
          </ul>
          <p className="text-[16px] leading-6 text-ink-2"><span className="font-semibold text-ink">Related roles: </span>{course.roles.map(roleName).join(", ")}</p>
        </section>

        <section aria-labelledby="assessment" className="flex flex-col gap-4">
          <h2 id="assessment" className={h2}>Assessment and project</h2>
          <p className="text-[17px] leading-[27px] text-ink-2">
            The assessment has {course.assessment.items.length} questions, scored on our server. You need {Math.round(course.assessment.passMark * 100)}% overall. A skill is recorded as assessed only if you answered at least {MIN_ITEMS_PER_SKILL} of its questions and reached the same mark on them. Choice order is shuffled for every attempt, and you can start up to {MAX_ASSESSMENT_ATTEMPTS_PER_DAY} attempts in 24 hours. Answers and explanations appear after you submit.
          </p>
          <div className="rounded-lg bg-surface p-5 shadow-1">
            <h3 className="text-[19px] font-[680] text-ink">Project: {course.project.title}</h3>
            <div className="mt-3"><Prose text={course.project.brief} /></div>
            <h4 className="mt-4 text-[16px] font-semibold text-ink">Deliverables</h4>
            <ul className="mt-1.5 list-disc space-y-1.5 pl-6 text-[16px] leading-6 text-ink-2">{course.project.deliverables.map((d) => <li key={d}>{d}</li>)}</ul>
            <h4 className="mt-4 text-[16px] font-semibold text-ink">How it is judged</h4>
            <ul className="mt-1.5 list-disc space-y-1 pl-6 text-[16px] leading-6 text-ink-2">{course.project.rubric.map((r) => <li key={r.criterion}>{r.criterion} ({Math.round(r.weight * 100)}%)</li>)}</ul>
            <p className="mt-3 text-[14px] text-ink-3"><a className="font-semibold text-ink underline" href={`/app/proof/courses/${course.slug}/project`}>Open the project to submit your work</a> (sign-in required). About {course.project.estimatedHours} h. {course.completion.projectRequired ? "An accepted project is required to complete this course." : "The project is optional for completing this course, and it is the way to earn the demonstrated level."}</p>
          </div>
          {course.simulation && (
            <div className="rounded-lg bg-surface p-5 shadow-1">
              <h3 className="text-[19px] font-[680] text-ink">Simulation: {course.simulation.title}</h3>
              <div className="mt-3"><Prose text={course.simulation.scenario} /></div>
            </div>
          )}
        </section>

        <section aria-labelledby="completion" className="flex flex-col gap-4">
          <h2 id="completion" className={h2}>What counts as completing it</h2>
          <ul className="list-disc space-y-1.5 pl-6 text-[17px] leading-[26px] text-ink-2">
            <li>Pass the checkpoint questions of every lesson. Your answers are scored by our server.</li>
            <li>Score at least {Math.round(course.completion.assessmentPassMark * 100)}% on the course assessment.</li>
            {course.completion.projectRequired && <li>Have your course project accepted.</li>}
          </ul>
          <p className="text-[15px] leading-6 text-ink-3">Completion is recorded against version {course.version}. A certificate names that version, has a unique id anyone can check at /verify, and is honest about its limits:</p>
          <ul className="list-disc space-y-1 pl-6 text-[15px] leading-6 text-ink-3">{CERTIFICATE_NOT_CLAIMED.map((x) => <li key={x}>{x}</li>)}</ul>
        </section>

        <section aria-labelledby="refs" className="flex flex-col gap-4">
          <h2 id="refs" className={h2}>References</h2>
          <ul className="flex flex-col gap-3">
            {course.references.map((r) => (
              <li key={r.url} className="text-[16px] leading-6 text-ink-2">
                <a href={r.url} rel="noopener noreferrer nofollow" className="font-semibold text-accent-soft-ink underline underline-offset-2">{r.title}</a>
                <span className="block text-[14px] text-ink-3">{r.note}</span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="a11y" className="flex flex-col gap-3">
          <h2 id="a11y" className={h2}>Accessibility</h2>
          <p className="text-[16px] leading-6 text-ink-2">{course.accessibilityNotes}</p>
        </section>

        {course.nextCourses.length > 0 && (
          <section aria-labelledby="next" className="flex flex-col gap-3">
            <h2 id="next" className={h2}>After this course</h2>
            <ul className="list-disc space-y-1.5 pl-6 text-[17px] text-ink-2">{course.nextCourses.map((n) => <li key={n}>{titles.has(n) ? <Link href={`/learn/${n}`} className="text-accent-soft-ink underline underline-offset-2">{titles.get(n)}</Link> : n.replace(/-/g, " ")}</li>)}</ul>
          </section>
        )}
      </div>
    </article>
  );
}
