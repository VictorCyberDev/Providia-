import Link from "next/link";
import type { RoleGroup } from "@/lib/career/framework";
import { READINESS_DISCLAIMER, FRAMEWORK_HONESTY } from "@/lib/career/copy";
import { btn, Card, Chip } from "./ui";

const STEPS = [
  { title: "Choose a role you are aiming for", body: "Every role lists exactly which skills it asks for and why. You can keep several goals and mark one as primary." },
  { title: "See where you stand, in plain terms", body: "Your learning, assessments and accepted work are matched against the role. Anything with no evidence is shown as unknown, not as a failing." },
  { title: "Follow the next best step", body: "You get one next action with its reasons, a learning path with what you have already covered left out, and projects that produce proof." },
];

/** First-run guidance for someone with no goal. A useful starting point, not a blank dashboard and not a quiz. */
export function FirstRun({ groups, hasEvidence }: { groups: RoleGroup[]; hasEvidence: boolean }) {
  const lead = groups[0];
  return (
    <div className="flex flex-col gap-8">
      <Card className="flex flex-col gap-4">
        <h2 className="text-[22px] font-bold tracking-[-0.02em] text-ink">Career Intelligence turns a goal into a plan you can check</h2>
        <p className="max-w-2xl text-[15px] leading-6 text-ink-2">It is not a personality quiz and it does not guess. You pick a target role, and Providia compares your recorded evidence with what that role asks for, then shows the gaps, the proof you still need and the courses, projects and simulations that close them.</p>
        <ol className="grid gap-4 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex flex-col gap-1.5 rounded-md bg-surface-2 p-4">
              <p className="text-[13px] font-bold uppercase tracking-[0.07em] text-ink-3">Step {i + 1}</p>
              <p className="text-[16px] font-semibold text-ink">{s.title}</p>
              <p className="text-[14px] leading-[22px] text-ink-2">{s.body}</p>
            </li>
          ))}
        </ol>
        <p className="text-[14px] leading-[22px] text-ink-3">{READINESS_DISCLAIMER} {FRAMEWORK_HONESTY}</p>
        {!hasEvidence && <p className="text-[14px] leading-[22px] text-ink-3">You have no recorded evidence yet. That is fine: you start with everything unknown, and each lesson, assessment and accepted project adds to the record.</p>}
      </Card>

      {lead && (
        <section aria-labelledby="start-here" className="flex flex-col gap-4">
          <div>
            <h2 id="start-here" className="text-[22px] font-bold tracking-[-0.02em] text-ink">Start with a role in {lead.schoolName}</h2>
            <p className="mt-1 max-w-3xl text-[14px] leading-[22px] text-ink-3">{lead.basis}</p>
          </div>
          <ul className="grid gap-4 md:grid-cols-2">
            {lead.roles.slice(0, 4).map((r) => (
              <li key={r.id} className="list-none">
                <article className="relative flex h-full flex-col gap-2 rounded-lg bg-surface p-5 shadow-1 ring-1 ring-transparent focus-within:ring-accent hover:ring-line">
                  <p><Chip>{r.family}</Chip></p>
                  <h3 className="text-[18px] font-[680] leading-tight text-ink"><Link href={`/app/career/roles/${r.id}`} className="outline-offset-4 after:absolute after:inset-0 hover:underline">{r.name}</Link></h3>
                  <p className="text-[15px] leading-[22px] text-ink-2">{r.summary}</p>
                </article>
              </li>
            ))}
          </ul>
          <p><Link href="/app/career/roles" className={btn.secondary}>See all {groups.reduce((n, g) => n + g.roles.length, 0)} roles across {groups.length} schools</Link></p>
        </section>
      )}
    </div>
  );
}
