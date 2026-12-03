import { ClaimAuditMap } from "@/components/learn/ClaimAuditMap";
import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { checkpointForDisplay, flattenLessons, formatMinutes, lessonNeighbours } from "@/domain/learn/progress";
import { Checkpoint } from "@/components/learn/Checkpoint";
import { LecturerPanel } from "@/components/learn/LecturerPanel";
import { Inline, Prose } from "@/components/learn/Prose";
import { Chip, PROBLEM_COPY, ProgressBar, btn } from "@/components/learn/ui";
import { JsonLd } from "@/components/web/JsonLd";
import { SITE_URL } from "@/lib/config";
import { learnDeps } from "@/lib/learn/runtime";
import { checkpointViews } from "@/lib/learn/service";
import { viewerFor } from "@/lib/learn/page-data";
import { courseBySlug } from "@/lib/learn/source";
import { getDraftEditorialPractice } from "@/lib/learn/draft-editorial-practice";

type Props = { params: Promise<{ slug: string; lessonId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const plain = (s: string) => s.replace(/[`*_#>|]/g, "").replace(/\s+/g, " ").trim();
const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, "")}…`);
const h2 = "text-[23px] font-[700] leading-[30px] tracking-[-0.02em] text-ink";
function find(slug: string, lessonId: string) { const course = courseBySlug(slug); const lesson = course?.modules.flatMap((m) => m.lessons).find((l) => l.id === lessonId); return course && lesson ? { course, lesson } : null; }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, lessonId } = await params; const f = find(slug, lessonId); if (!f) return { title: "Lesson not found" };
  return { title: `${f.lesson.title} | ${f.course.title} | Providia Learn`, description: clip(plain(f.lesson.objectives[0] ? `${f.lesson.objectives[0]} ${f.lesson.explanation}` : f.lesson.explanation), 158), alternates: { canonical: `/learn/${slug}/${lessonId}` } };
}

export default async function LessonPage({ params, searchParams }: Props) {
  const { slug, lessonId } = await params; const f = find(slug, lessonId); if (!f) notFound();
  const { course, lesson } = f;
  const editorialPractice = getDraftEditorialPractice(course.slug, course.version, lesson.id, {
    demo: process.env.NEXT_PUBLIC_DEMO_MODE === "1",
    explicitlyEnabled: process.env.LEARN_DRAFT_EDITORIAL_PREVIEW === "1",
  });
  const moduleVisual = "format" in course && course.format === "short-v1"
    ? course.modules.find(m => m.lessons.some(l => l.id === lessonId))?.visual
    : null;
  const sp = await searchParams; const nav = lessonNeighbours(course, lessonId)!; const all = flattenLessons(course); const viewer = await viewerFor(course); const status = viewer.kind === "in" ? viewer.status : null; const here = `/learn/${slug}/${lessonId}`;
  if (viewer.kind === "in" && status?.enrolled) { const uid = viewer.learner.id; after(async () => { try { await learnDeps().store.touch(uid, slug, course.version, lessonId); } catch { /* resume position is non-critical */ } }); }
  const row = status?.rows.find((r) => r.lessonId === lessonId); const state = status?.progress.states[lessonId]; const mode = viewer.kind === "in" ? (status ? "in" : "unavailable") : viewer.kind; const views = row ? checkpointViews(course, lessonId, row.lastAnswers, row.passed) : []; const problemCode = typeof sp.problem === "string" ? sp.problem : undefined; const url = `${SITE_URL}${here}`;

  return (
    <article className="mx-auto grid max-w-[1100px] gap-10 px-5 pb-20 pt-5 lg:grid-cols-[minmax(0,720px)_280px] lg:pt-10">
      <JsonLd data={{ "@context": "https://schema.org", "@graph": [{ "@type": "LearningResource", name: lesson.title, url, learningResourceType: "lesson", timeRequired: `PT${lesson.minutes}M`, teaches: lesson.objectives, isPartOf: { "@type": "Course", name: course.title, url: `${SITE_URL}/learn/${course.slug}`, provider: { "@type": "Organization", name: "Providia", url: SITE_URL } }, provider: { "@type": "Organization", name: "Providia", url: SITE_URL } }, { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Learn", item: `${SITE_URL}/learn` }, { "@type": "ListItem", position: 2, name: course.title, item: `${SITE_URL}/learn/${course.slug}` }, { "@type": "ListItem", position: 3, name: lesson.title, item: url }] }] }} />
      <div className="flex min-w-0 flex-col gap-10">
        <header className="flex flex-col gap-3 rounded-xl border border-line bg-surface px-4 py-5 shadow-1 sm:px-6">
          <nav aria-label="Breadcrumb" className="text-[14px] text-ink-3"><Link href="/learn" className="hover:text-ink">Learn</Link> / <Link href={`/learn/${course.slug}`} className="hover:text-ink">{course.title}</Link></nav>
          <p className="flex flex-wrap items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3"><span>Module {nav.current!.moduleIndex + 1}: {nav.current!.moduleTitle}</span><span aria-hidden>·</span><span>Lesson {nav.current!.indexInCourse + 1} of {all.length}</span><span aria-hidden>·</span><span>{formatMinutes(lesson.minutes)}</span>{state === "passed" && <Chip tone="accent">Passed</Chip>}{state === "attempted" && <Chip tone="warning">In progress</Chip>}</p>
          <h1 className="text-[30px] font-[740] leading-[36px] tracking-[-0.03em] lg:text-[40px] lg:leading-[46px]">{lesson.title}</h1>
          <nav aria-label="Lesson modes" className="mt-2 flex flex-wrap gap-2 text-[14px] font-semibold">
            {lesson.watch ? <a href="#watch" className="rounded-full bg-accent-soft px-4 py-2 text-accent-soft-ink hover:underline">Watch</a> : <span aria-disabled="true" title="This lesson has no verified video" className="rounded-full bg-surface-2 px-4 py-2 text-ink-3">Watch · when available</span>}
            <a href="#read" className="rounded-full bg-surface px-4 py-2 text-ink shadow-1 hover:underline">Read</a>
            <a href="#practice" className="rounded-full bg-surface px-4 py-2 text-ink shadow-1 hover:underline">Practice</a>
            <a href="#checkpoint" className="rounded-full bg-accent-soft px-4 py-2 text-accent-soft-ink hover:underline">Checkpoint</a>
          </nav>
        </header>

        <section aria-labelledby="objectives" className="rounded-lg bg-accent-soft p-5"><h2 id="objectives" className="text-[17px] font-[680] text-ink">By the end of this lesson you will be able to</h2><ul className="mt-2 list-disc space-y-1.5 pl-6 text-[17px] leading-[26px] text-ink">{lesson.objectives.map((o) => <li key={o}>{o}</li>)}</ul></section>

        {lesson.watch && <section id="watch" aria-labelledby="watch-title" className="rounded-lg bg-surface p-5 shadow-1"><h2 id="watch-title" className={h2}>Watch</h2><p className="mt-2 text-[15px] leading-6 text-ink-3">{lesson.watch.title} · {formatMinutes(lesson.watch.durationMinutes)}. Video is optional; the complete lesson remains readable below.</p><p className="mt-4"><a href={lesson.watch.url} target="_blank" rel="noopener noreferrer" className={btn.primary}>Watch verified lesson video</a></p>{lesson.watch.transcript && <details className="mt-4"><summary className="cursor-pointer font-semibold text-ink">Transcript</summary><div className="mt-3"><Prose text={lesson.watch.transcript} /></div></details>}</section>}

        {moduleVisual && (
          <figure className="overflow-hidden rounded-lg bg-surface shadow-1">
            <Image src={moduleVisual.src} alt={moduleVisual.alt} width={960} height={540}
              loading="lazy" sizes="(max-width: 768px) 100vw, 720px" className="h-auto w-full" />
            <figcaption className="space-y-2 px-4 py-3 text-[14px] leading-6 text-ink-2">
              <details><summary className="min-h-11 cursor-pointer py-2 font-semibold text-ink">Full diagram description (text-only)</summary>
                <p className="pb-2">{moduleVisual.textAlternative}</p>
              </details>
              <p className="text-[12px] text-ink-3">Image rights: {moduleVisual.rights}</p>
            </figcaption>
          </figure>
        )}
        <section id="read" aria-labelledby="explain" className="flex flex-col gap-4"><h2 id="explain" className={h2}>Read: the idea</h2><Prose text={lesson.explanation} /></section>
        <section aria-labelledby="example" className="flex flex-col gap-4"><h2 id="example" className={h2}>Example: {lesson.example.title}</h2><Prose text={lesson.example.body} /></section>
        {lesson.workedExample && <section aria-labelledby="worked" className="flex flex-col gap-4"><h2 id="worked" className={h2}>Worked example: {lesson.workedExample.title}</h2><ol className="list-decimal space-y-3 pl-6 text-[17px] leading-[1.65] text-ink-2 marker:font-semibold marker:text-ink">{lesson.workedExample.steps.map((s, i) => <li key={i} className="pl-1"><Inline text={s} /></li>)}</ol></section>}
        <section aria-labelledby="misconception" className="rounded-lg bg-warning-soft p-5"><h2 id="misconception" className="text-[17px] font-[680] text-ink">A common misconception</h2><p className="mt-2 text-[17px] leading-[26px] text-ink"><span className="font-semibold">The belief: </span><Inline text={lesson.misconception.belief} /></p><p className="mt-2 text-[17px] leading-[26px] text-ink"><span className="font-semibold">What is actually true: </span><Inline text={lesson.misconception.correction} /></p></section>
        <section id="practice" aria-labelledby="exercise" className="flex flex-col gap-4"><h2 id="exercise" className={h2}>Practice: try it yourself</h2><Prose text={lesson.exercise.prompt} /><details className="rounded-md bg-surface px-4 py-3 shadow-1"><summary className="min-h-11 cursor-pointer py-2 text-[16px] font-semibold text-ink">Guidance if you are stuck</summary><div className="pb-2 pt-1"><Prose text={lesson.exercise.guidance} /></div></details><details className="rounded-md bg-surface px-4 py-3 shadow-1"><summary className="min-h-11 cursor-pointer py-2 text-[16px] font-semibold text-ink">Check your own work</summary><div className="pb-2 pt-1"><Prose text={lesson.exercise.selfCheck} /></div></details><p className="text-[14px] text-ink-3">This exercise is a self-check. It is not scored and does not count towards your progress or your skill record.</p></section>
        {editorialPractice && (
          <section id="draft-editorial-practice" aria-labelledby="draft-editorial-title" className="flex flex-col gap-4 rounded-lg bg-surface p-5">
            <h2 id="draft-editorial-title" className={h2}>{editorialPractice.title}</h2>
            <p className="text-[14px] text-ink-3">Unreviewed editorial preview. This exercise does not affect course progress, grades, or certificates.</p>
            <ClaimAuditMap />
            <Prose text={editorialPractice.prompt} />
            <details className="rounded-md bg-surface-2 px-4 py-3">
              <summary className="min-h-11 cursor-pointer py-2 font-semibold text-ink">Guidance</summary>
              <Prose text={editorialPractice.guidance} />
            </details>
            <details className="rounded-md bg-surface-2 px-4 py-3">
              <summary className="min-h-11 cursor-pointer py-2 font-semibold text-ink">Check your own work</summary>
              <Prose text={editorialPractice.selfCheck} />
            </details>
          </section>
        )}
        {mode === "in" && row?.passed !== true && (
          <p role="note" className="rounded-lg bg-accent-soft px-4 py-3 text-[15px] leading-6 text-ink">
            Finish this lesson by completing the scored checkpoint below. Reading or skipping to the next lesson does not mark this lesson passed. You can retry after feedback.
          </p>
        )}
        <Checkpoint courseSlug={course.slug} lessonId={lesson.id} questions={checkpointForDisplay(lesson)} mode={mode} next={here} views={views} passed={row?.passed === true} bestScore={row?.bestScore ?? null} attempts={row?.attempts ?? 0} problem={problemCode ? PROBLEM_COPY[problemCode] : undefined} justSubmitted={sp.checked === "1"} />
        <section aria-labelledby="recap" className="flex flex-col gap-3"><h2 id="recap" className={h2}>Recap</h2><Prose text={lesson.recap} /></section>
        <nav aria-label="Lesson navigation" className="flex flex-col gap-3 border-t border-line pt-6 sm:flex-row sm:justify-between">{nav.previous ? <Link href={`/learn/${course.slug}/${nav.previous.id}`} rel="prev" className={btn.secondary}>Previous: {nav.previous.title}</Link> : <span />}{nav.next ? <Link href={`/learn/${course.slug}/${nav.next.id}`} rel="next" className={btn.primary}>Next lesson: {nav.next.title}</Link> : <Link href={mode === "in" ? `/app/learn/${course.slug}/assessment` : `/learn/${course.slug}`} className={btn.primary}>{mode === "in" ? "Go to the assessment" : "Back to the course"}</Link>}</nav>
      </div>
      <aside aria-label="Course outline" className="lg:sticky lg:top-6 lg:self-start"><details open className="rounded-lg bg-surface p-4 shadow-1" id="outline"><summary className="min-h-11 cursor-pointer py-2 text-[16px] font-semibold text-ink">Course outline</summary>{status?.enrolled && <div className="mb-3 flex flex-col gap-1"><ProgressBar value={status.progress.percent} label={`${status.progress.lessonsPassed} of ${status.progress.lessonsTotal} lessons passed`} /><p className="text-[13px] text-ink-3">{status.progress.lessonsPassed} of {status.progress.lessonsTotal} passed</p></div>}<ol className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto text-[14px]">{course.modules.map((m, mi) => <li key={m.id}><p className="font-semibold text-ink">{mi + 1}. {m.title}</p><ol className="mt-1 flex flex-col">{m.lessons.map((l) => { const st = status?.progress.states[l.id]; return <li key={l.id}><Link href={`/learn/${course.slug}/${l.id}`} aria-current={l.id === lessonId ? "page" : undefined} className={`flex min-h-10 items-center justify-between gap-2 rounded px-2 py-1.5 ${l.id === lessonId ? "bg-accent-soft font-semibold text-ink" : "text-ink-2 hover:bg-surface-2"}`}><span>{l.title}</span>{st === "passed" && <span aria-label="Passed" className="text-accent-soft-ink">✓</span>}</Link></li>; })}</ol></li>)}</ol></details>{viewer.kind === "in" && <div className="mt-4"><LecturerPanel courseSlug={course.slug} lessonId={lesson.id} checkpointAttempts={(row?.lastAnswers ?? []).flatMap((a, index) => (a.chosen === null ? [] : [{ index, selected: a.chosen }]))} offlineHelp={{ recap: lesson.recap, misconception: lesson.misconception, ...(lesson.workedExample ? { workedExample: lesson.workedExample } : {}) }} /></div>}</aside>
    </article>
  );
}
