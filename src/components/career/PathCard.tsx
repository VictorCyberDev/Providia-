import Link from "next/link";
import type { PathView, StepStatus } from "@/lib/career/learning-path";
import { btn, Chip, ProgressBar } from "./ui";

const STATUS: Record<StepStatus, { label: string; tone: "neutral" | "accent" | "warning" }> = {
  done: { label: "Covered by your evidence", tone: "accent" },
  in_progress: { label: "In progress", tone: "warning" },
  not_started: { label: "Not started", tone: "neutral" },
  unavailable: { label: "Course not published yet", tone: "neutral" },
};

/** The recommended learning path for the role, with the remaining steps given what the learner has already evidenced. */
export function PathCard({ path }: { path: PathView }) {
  const pct = path.requiredTotal ? Math.round((100 * path.requiredDone) / path.requiredTotal) : 0;
  return (
    <div className="flex flex-col gap-4 rounded-lg bg-surface p-5 shadow-1">
      <div>
        <h3 className="text-[19px] font-[680] leading-tight text-ink">{path.title}</h3>
        <p className="mt-1.5 text-[15px] leading-6 text-ink-2">{path.summary}</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <ProgressBar value={pct} label={`${path.requiredDone} of ${path.requiredTotal} required steps covered`} />
        <p className="text-[14px] text-ink-2">
          {path.complete ? "Every required step is covered by your evidence." : `${path.requiredRemaining} required step${path.requiredRemaining === 1 ? "" : "s"} remaining of ${path.requiredTotal}.`}
          {path.unavailable > 0 && ` ${path.unavailable} step${path.unavailable === 1 ? " has" : "s have"} no published course yet.`}
        </p>
        <p className="text-[13px] leading-5 text-ink-3">Covered means the skills a course teaches already reach the level its assessment gives, so you are not sent back through material you have evidenced. It is not a course completion record.</p>
      </div>

      <ol className="flex flex-col gap-2">
        {path.steps.map((s) => {
          const next = s.course === path.nextCourse;
          const st = STATUS[s.status];
          return (
            <li key={s.index} className={next ? "rounded-md bg-accent-soft px-4 py-3 ring-1 ring-accent" : "rounded-md bg-surface-2 px-4 py-3"} aria-current={next ? "step" : undefined}>
              <p className="flex flex-wrap items-center gap-2">
                <span className="text-[14px] font-bold tabular-nums text-ink-3">{s.index}</span>
                {s.title && s.status !== "unavailable" ? <Link href={`/learn/${s.course}`} className="text-[16px] font-semibold text-ink underline-offset-4 hover:underline">{s.title}</Link> : <span className="text-[16px] font-semibold text-ink">{s.title ?? s.course}</span>}
                {next && <Chip tone="accent">Next</Chip>}
                <Chip tone={st.tone}>{st.label}</Chip>
                {s.optional && <Chip>Optional</Chip>}
                {s.estimatedHours !== null && <span className="text-[12px] text-ink-3">about {s.estimatedHours} h</span>}
              </p>
              {s.milestone && <p className="mt-1.5 text-[14px] leading-[22px] text-ink-2">Milestone: {s.milestone}</p>}
            </li>
          );
        })}
      </ol>

      {path.proofGenerated.length > 0 && (
        <div>
          <p className="text-[15px] font-semibold text-ink">What finishing it can leave you with</p>
          <ul className="mt-1.5 list-disc pl-5 text-[15px] leading-6 text-ink-2">{path.proofGenerated.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      )}
      {path.nextCourse && <p><Link href={`/learn/${path.nextCourse}`} className={btn.primary}>Open the next course</Link></p>}
      {path.alsoMapped.length > 0 && <p className="text-[13px] text-ink-3">Also mapped to this role: {path.alsoMapped.map((p) => p.title).join(", ")}.</p>}
    </div>
  );
}
