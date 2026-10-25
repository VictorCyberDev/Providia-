import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { CourseTaskSubmit, type CourseTaskPublic } from "@/components/proof/CourseTaskSubmit";
import { COURSE_TASK_NOT_PROVEN, MIN_WORDS_PER_DELIVERABLE, MIN_WORDS_PER_SIM_TASK, courseProjectTask, courseSimulationTask } from "@/domain/mastery/course-tasks";
import { courseBySlug } from "@/lib/learn/source";
import { NOT_PROVEN } from "@/domain/mastery/policy";

/** /app/proof/courses/<slug>/project and /simulation: the course's applied task, submitted through the mastery pipeline. */
type Props = { params: Promise<{ slug: string; task: string }> };
export const dynamic = "force-dynamic";

function load(slug: string, task: string): CourseTaskPublic | null {
  const course = courseBySlug(slug);
  if (!course || (task !== "project" && task !== "simulation")) return null;
  const def = task === "project" ? courseProjectTask(course) : courseSimulationTask(course);
  if (!def) return null;
  const sim = task === "simulation";
  return {
    kind: def.kind,
    courseSlug: course.slug,
    courseTitle: course.title,
    courseVersion: course.version,
    title: def.title,
    brief: sim ? course.simulation!.scenario : course.project.brief,
    prompts: sim ? course.simulation!.tasks : course.project.deliverables,
    minWords: sim ? MIN_WORDS_PER_SIM_TASK : MIN_WORDS_PER_DELIVERABLE,
    judged: def.rubric.judged.map((j) => ({ id: j.id, label: j.label, descriptor: j.descriptor })),
    notProven: [...NOT_PROVEN, ...COURSE_TASK_NOT_PROVEN],
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, task } = await params;
  const t = load(slug, task);
  return { title: t ? t.title : "Course task" };
}

export default async function CourseTaskPage({ params }: Props) {
  const { slug, task } = await params;
  const t = load(slug, task);
  if (!t) notFound();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow={t.kind === "course_simulation" ? "Course simulation" : "Course project"} title={t.title} subtitle={`${t.courseTitle}, version ${t.courseVersion}. Needs enrolment in this version.`} />
      <CourseTaskSubmit task={t} />
    </div>
  );
}
