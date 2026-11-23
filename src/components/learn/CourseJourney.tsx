import type { Course } from "@/domain/learn/course";

/** Zero-script, low-bandwidth progress map shared by all historical and short courses.
 * It does not infer achievement from views: the server decides every passed state.
 */
export function CourseJourney({
  course,
  lessonsPassed,
  assessmentPassed,
  projectAccepted,
}: {
  course: Course;
  lessonsPassed: boolean;
  assessmentPassed: boolean;
  projectAccepted: boolean;
}) {
  const steps = [
    { title: "Read and practise", description: `Work through ${course.modules.length} modules and try each worked exercise.`, done: lessonsPassed },
    { title: "Pass each checkpoint", description: "Your answers are graded by the server, not by opening a lesson.", done: lessonsPassed },
    { title: "Pass the assessment", description: `Score at least ${Math.round(course.assessment.passMark * 100)}% on the versioned assessment.`, done: assessmentPassed },
    { title: "Submit a real project", description: course.completion.projectRequired ? "Submit your own work and receive an actual acceptance decision before a certificate." : "Apply the skill and keep a usable work artifact.", done: projectAccepted },
  ];
  return (
    <section aria-labelledby="course-journey-heading" className="rounded-xl border border-line bg-surface px-4 py-5 sm:px-6" data-testid="learn-course-journey">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="course-journey-heading" className="text-[22px] font-bold tracking-[-0.02em] text-ink">Your route from learning to proof</h2>
          <p className="mt-1 max-w-2xl text-[14px] leading-6 text-ink-3">Four honest milestones. Reading alone never earns a certificate; keep going until your work has been assessed.</p>
        </div>
        <span className="rounded-full bg-accent-soft px-3 py-1.5 text-[12px] font-semibold text-accent-soft-ink">Text-first · low data</span>
      </div>
      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((step, i) => (
          <li key={step.title} className="rounded-lg bg-bg p-4 shadow-[inset_0_0_0_1px_var(--pv-line)]">
            <div className="flex items-center justify-between gap-2">
              <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-accent-soft text-[15px] font-bold text-accent-soft-ink">{i + 1}</span>
              <span className={step.done ? "text-[12px] font-semibold text-accent-soft-ink" : "text-[12px] text-ink-3"}>
                {step.done ? "Verified" : "Not yet verified"}
              </span>
            </div>
            <h3 className="mt-3 text-[16px] font-semibold text-ink">{step.title}</h3>
            <p className="mt-1 text-[13px] leading-5 text-ink-2">{step.description}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
