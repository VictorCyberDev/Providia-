import Link from "next/link";
import { GAP_KIND_COPY } from "@/lib/career/copy";
import type { GapView } from "@/lib/career/overview";
import { Chip, LevelBadge } from "./ui";

/** Gaps in impact order. Each one says why it ranks there, what the role does with the skill, and what to do about it. */
export function GapList({ gaps }: { gaps: GapView[] }) {
  if (!gaps.length) return <p className="rounded-lg bg-surface p-5 text-[15px] leading-6 text-ink-2 shadow-1">No gaps: every requirement for this role is met by valid evidence.</p>;
  return (
    <ol className="flex flex-col gap-3">
      {gaps.map((g) => (
        <li key={g.skill} className="list-none">
          <details open={g.rank === 1} className="group rounded-lg bg-surface shadow-1">
            <summary className="flex min-h-14 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1.5 px-5 py-3">
              <span className="w-6 shrink-0 text-[15px] font-bold tabular-nums text-ink-3" aria-label={`Rank ${g.rank}`}>{g.rank}</span>
              <span className="min-w-0 flex-1 text-[16px] font-semibold text-ink">{g.skillName}</span>
              <span className="flex flex-wrap items-center gap-1.5">
                <Chip tone={g.kind === "weak" ? "warning" : "neutral"}>{GAP_KIND_COPY[g.kind].title}</Chip>
                <Chip>{g.importance}</Chip>
                <LevelBadge level={g.level} label={g.levelLabel} />
                <span className="text-[12px] text-ink-3" aria-label={`Target ${g.targetLabel}`}>to {g.targetLabel}</span>
              </span>
            </summary>
            <div className="flex flex-col gap-4 border-t border-line px-5 pb-5 pt-4">
              <p className="text-[14px] font-semibold text-ink-3">{g.impact[0]!.toUpperCase() + g.impact.slice(1)}</p>
              <p className="text-[15px] leading-6 text-ink-2"><span className="font-semibold text-ink">Where you are. </span>{g.reason}</p>
              <p className="text-[15px] leading-6 text-ink-2"><span className="font-semibold text-ink">Why the role needs it. </span>{g.whyRole}</p>
              <p className="text-[14px] leading-[22px] text-ink-3">{GAP_KIND_COPY[g.kind].blurb}</p>

              {g.prerequisitesUnmet.length > 0 && (
                <p className="text-[15px] leading-6 text-ink-2"><span className="font-semibold text-ink">Comes first. </span>{g.prerequisitesUnmet.map((p) => `${p.name} (${p.levelLabel.toLowerCase()})`).join(", ")} {g.prerequisitesUnmet.length === 1 ? "is" : "are"} a foundation for this skill and not yet practised.</p>
              )}

              {g.verifyWith && (
                <div>
                  <p className="text-[15px] font-semibold text-ink">What would verify your claim</p>
                  <ul className="mt-1.5 list-disc pl-5 text-[15px] leading-6 text-ink-2">{g.verifyWith.map((v) => <li key={v}>{v}</li>)}</ul>
                </div>
              )}

              <div>
                <p className="text-[15px] font-semibold text-ink">Courses</p>
                {g.courses.length ? (
                  <ul className="mt-2 flex flex-col gap-2">
                    {g.courses.map((c) => (
                      <li key={c.slug} className="text-[15px] leading-6 text-ink-2">
                        <Link href={c.href} className="font-semibold text-accent underline-offset-4 hover:underline">{c.title}</Link>
                        <span className="text-ink-3"> · about {c.estimatedHours} h · can take you to {c.upToLabel.toLowerCase()}{c.hasAssessment ? " · assessment" : ""}{c.hasProject ? " · project" : ""}{c.hasSimulation ? " · simulation" : ""}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-[15px] leading-6 text-ink-3">No published Providia course teaches this skill yet. We do not recommend a course that does not exist.</p>
                )}
              </div>

              {g.proofTasks.length > 0 && (
                <div>
                  <p className="text-[15px] font-semibold text-ink">Projects, simulations and assessments</p>
                  <ul className="mt-2 flex flex-col gap-2">
                    {g.proofTasks.map((t) => (
                      <li key={`${t.kind}:${t.id}`} className="text-[15px] leading-6 text-ink-2">
                        <Link href={t.href} className="font-semibold text-accent underline-offset-4 hover:underline">{t.title}</Link>
                        <span className="text-ink-3"> · {t.kind} · {t.effort} · a successful result can establish up to {t.upToLabel.toLowerCase()}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </details>
        </li>
      ))}
    </ol>
  );
}
