import { STATUS_LABEL } from "@/lib/career/copy";
import type { CompetencyView } from "@/lib/career/overview";
import { Chip, LevelBadge } from "./ui";

/** Competency to skill, with the level badge, the level the role expects, and whether the requirement is met. */
export function SkillMap({ competencies }: { competencies: CompetencyView[] }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {competencies.map((c) => (
        <section key={c.id} aria-label={c.name} className="rounded-lg bg-surface p-5 shadow-1">
          <h3 className="text-[17px] font-[680] leading-tight text-ink">{c.name}</h3>
          <ul className="mt-3 flex flex-col divide-y divide-line">
            {c.skills.map((s) => (
              <li key={s.skill} className="flex flex-col gap-1.5 py-2.5 first:pt-0 last:pb-0">
                <p className="text-[15px] font-semibold text-ink">{s.name}</p>
                <p className="flex flex-wrap items-center gap-1.5">
                  <LevelBadge level={s.level} label={s.levelLabel} />
                  <span className="text-[12px] text-ink-3">role expects {s.targetLabel.toLowerCase()}</span>
                  <Chip tone={s.status === "met" ? "accent" : s.status === "needs_evidence" ? "warning" : "neutral"}>{STATUS_LABEL[s.status]}</Chip>
                  <Chip>{s.importance}</Chip>
                </p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
