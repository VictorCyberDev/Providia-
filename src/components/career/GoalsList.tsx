import Link from "next/link";
import type { GoalView } from "@/lib/career/overview";
import { btn, Chip } from "./ui";

function Facts({ g }: { g: GoalView }) {
  const bits = [g.seniority && `Seniority: ${g.seniority}`, g.geography && `Where: ${g.geography}`, g.horizonMonths && `Horizon: ${g.horizonMonths} months`, g.workStyle && `Style: ${g.workStyle}`].filter(Boolean);
  return (
    <>
      {bits.length > 0 && <p className="text-[14px] leading-[22px] text-ink-3">{bits.join(" · ")}</p>}
      {g.constraints && <p className="text-[14px] leading-[22px] text-ink-3">Constraints: {g.constraints}</p>}
    </>
  );
}

/** The learner's active goals with the plain-form actions: edit, make primary, archive. Exactly one is primary. */
export function GoalsList({ goals }: { goals: GoalView[] }) {
  return (
    <ul className="flex flex-col gap-4">
      {goals.map((g) => (
        <li key={g.id} className="list-none">
          <article className="flex flex-col gap-3 rounded-lg bg-surface p-5 shadow-1">
            <p className="flex flex-wrap items-center gap-2">
              {g.isPrimary ? <Chip tone="accent">Primary goal</Chip> : <Chip>Goal</Chip>}
              {g.family && <Chip>{g.family}</Chip>}
              {!g.known && <Chip tone="warning">Role no longer in the framework</Chip>}
            </p>
            <h2 className="text-[19px] font-[680] leading-tight text-ink">{g.roleName ?? g.roleId}</h2>
            {!g.known && <p className="text-[14px] leading-[22px] text-ink-3">This role is no longer in the career framework, so it cannot be assessed. Your goal is kept; choose another role to continue.</p>}
            <Facts g={g} />
            <div className="flex flex-wrap gap-2.5">
              {g.known && <Link href={`/app/career/roles/${g.roleId}`} className={btn.secondary}>Edit details</Link>}
              {!g.isPrimary && g.known && (
                <form action="/api/career/goals" method="post">
                  <input type="hidden" name="action" value="make_primary" />
                  <input type="hidden" name="goalId" value={g.id} />
                  <button type="submit" className={btn.quiet}>Make primary</button>
                </form>
              )}
              <form action="/api/career/goals" method="post">
                <input type="hidden" name="action" value="archive" />
                <input type="hidden" name="goalId" value={g.id} />
                <button type="submit" className={btn.quiet} aria-label={`Archive the goal ${g.roleName ?? g.roleId}`}>Archive</button>
              </form>
            </div>
          </article>
        </li>
      ))}
    </ul>
  );
}
