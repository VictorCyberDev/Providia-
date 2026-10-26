import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AttemptForm } from "@/components/learn/Assessment";
import { Checkpoint } from "@/components/learn/Checkpoint";
import { LecturerPanel } from "@/components/learn/LecturerPanel";

export const metadata: Metadata = { title: "Accessibility harness", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * Test-only page for tests/a11y-interaction.spec.ts. Signed-in learner screens (lecturer panel, scored checkpoint form, assessment attempt)
 * cannot render in a build without an account service, so this mounts the real components with static sample props.
 * It answers 404 unless the server was started with A11Y_HARNESS=1, so it is inert in every deployed environment.
 */
export default function A11yHarness() {
  if (process.env.A11Y_HARNESS !== "1") notFound();
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-10 px-5 py-10">
      <h1 className="text-[28px] font-bold text-ink">Accessibility harness</h1>
      <p className="text-ink-2">Sample props only. Nothing here is real learner data.</p>
      <LecturerPanel courseSlug="harness" lessonId="harness-lesson" offlineHelp={{ recap: "A sample recap for the offline panel.", misconception: { belief: "A sample belief", correction: "A sample correction." } }} />
      <Checkpoint
        courseSlug="harness"
        lessonId="harness-lesson"
        questions={[
          { question: "Which is a sample question?", choices: ["First choice", "Second choice", "Third choice"] },
          { question: "Which is another sample question?", choices: ["Alpha", "Beta"] },
        ]}
        mode="in"
        next="/a11y-harness"
        views={[]}
        passed={false}
        bestScore={null}
        attempts={0}
        justSubmitted={false}
      />
      <AttemptForm
        slug="harness"
        attemptId="attempt-harness"
        items={[
          { id: "i1", module: "m1", skill: "ai.sample", prompt: "Assessment sample question one?", choices: ["One", "Two", "Three", "Four"] },
          { id: "i2", module: "m1", skill: "ai.sample", prompt: "Assessment sample question two?", choices: ["Yes", "No"] },
        ]}
      />
    </main>
  );
}
