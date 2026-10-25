import { SENIORITY } from "@/lib/career/goals";
import type { GoalView } from "@/lib/career/overview";
import { btn, field, labelCls } from "./ui";

const SENIORITY_LABEL: Record<(typeof SENIORITY)[number], string> = { entry: "Entry level", junior: "Junior", mid: "Mid level", senior: "Senior" };

/**
 * Structured goal form: target role (fixed by the page), seniority, geography, work style, time horizon and constraints.
 * A plain HTML form posting to /api/career/goals: it works without JavaScript and the server validates every field.
 */
export function GoalForm({ roleId, existing, hasOtherGoals }: { roleId: string; existing: GoalView | null; hasOtherGoals: boolean }) {
  const id = `goal-${roleId}`;
  return (
    <form action="/api/career/goals" method="post" className="flex flex-col gap-4 rounded-lg bg-surface p-5 shadow-1">
      <input type="hidden" name="roleId" value={roleId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-seniority`} className={labelCls}>Seniority you are aiming for</label>
          <select id={`${id}-seniority`} name="seniority" defaultValue={existing?.seniority ?? ""} className={field}>
            <option value="">Not specified</option>
            {SENIORITY.map((s) => <option key={s} value={s}>{SENIORITY_LABEL[s]}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-horizon`} className={labelCls}>Time horizon, in months</label>
          <input id={`${id}-horizon`} name="horizonMonths" type="number" inputMode="numeric" min={1} max={120} defaultValue={existing?.horizonMonths ?? ""} placeholder="For example 12" className={field} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-geo`} className={labelCls}>Where you want to work</label>
          <input id={`${id}-geo`} name="geography" type="text" maxLength={80} defaultValue={existing?.geography ?? ""} placeholder="City, country or remote" className={field} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-style`} className={labelCls}>Work style</label>
          <input id={`${id}-style`} name="workStyle" type="text" maxLength={200} list={`${id}-styles`} defaultValue={existing?.workStyle ?? ""} placeholder="Remote, hybrid, on-site, freelance" className={field} />
          <datalist id={`${id}-styles`}>
            <option value="Remote" />
            <option value="Hybrid" />
            <option value="On-site" />
            <option value="Freelance" />
          </datalist>
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-constraints`} className={labelCls}>Constraints we should know about</label>
        <textarea id={`${id}-constraints`} name="constraints" rows={3} maxLength={500} defaultValue={existing?.constraints ?? ""} placeholder="Study hours per week, budget, visa limits, caring duties" className={`${field} py-3`} />
        <p className="text-[13px] text-ink-3">Optional. Constraints are kept with your goal. They never change your readiness, which comes only from your evidence.</p>
      </div>
      {hasOtherGoals && !existing?.isPrimary && (
        <label className="flex min-h-11 items-center gap-3 text-[15px] text-ink">
          <input type="checkbox" name="makePrimary" className="size-5" /> Make this my primary goal
        </label>
      )}
      <p className="flex flex-wrap items-center gap-3">
        <button type="submit" className={btn.primary}>{existing ? "Update this goal" : hasOtherGoals ? "Add this goal" : "Set as my goal"}</button>
        {existing?.isPrimary && <span className="text-[14px] text-ink-3">This is your primary goal.</span>}
      </p>
    </form>
  );
}
