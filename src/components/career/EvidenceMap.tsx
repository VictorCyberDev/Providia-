import type { EvidenceSkillView, GapView, PrimaryView } from "@/lib/career/overview";
import { AUTHORITY_LABEL, STATUS_LABEL } from "@/lib/career/copy";
import { btn, Chip, day, LevelBadge } from "./ui";

/** A plain HTML form that posts the learner's own claim. It works without JavaScript and can only ever record "Claimed". */
function DeclareForm({ skill, name }: { skill: string; name: string }) {
  return (
    <form action="/api/career/declare-skill" method="post" className="flex flex-col gap-2">
      <input type="hidden" name="skill" value={skill} />
      <button type="submit" className={btn.quiet}>I already know {name}: record my claim</button>
      <p className="text-[13px] leading-5 text-ink-3">This records a claim only. It shows as Claimed, never as evidence, until an assessment or accepted work backs it.</p>
    </form>
  );
}

/** Each requirement skill with every evidence record and what that kind of evidence proves (and does not). Nothing recorded is hidden. */
export function EvidenceMap({ p }: { p: PrimaryView }) {
  const gapOf = new Map<string, GapView>(p.gaps.map((g) => [g.skill, g]));
  return (
    <div className="flex flex-col gap-3">
      {p.evidenceMap.map((e: EvidenceSkillView) => {
        const gap = gapOf.get(e.skill);
        return (
          <details key={e.skill} className="rounded-lg bg-surface shadow-1">
            <summary className="flex min-h-14 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1.5 px-5 py-3">
              <span className="min-w-0 flex-1 text-[16px] font-semibold text-ink">{e.skillName}</span>
              <span className="flex flex-wrap items-center gap-1.5">
                <LevelBadge level={e.level} label={e.levelLabel} />
                <Chip tone={e.status === "met" ? "accent" : e.status === "needs_evidence" ? "warning" : "neutral"}>{STATUS_LABEL[e.status]}</Chip>
                <span className="text-[12px] text-ink-3">{e.records.length} record{e.records.length === 1 ? "" : "s"}</span>
              </span>
            </summary>
            <div className="flex flex-col gap-4 border-t border-line px-5 pb-5 pt-4">
              {e.records.length === 0 ? (
                <p className="text-[15px] leading-6 text-ink-2">Nothing is recorded for this skill. {p.readiness.unknownMeaning}</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {e.records.map((r) => (
                    <li key={r.id} className="rounded-md bg-surface-2 px-4 py-3">
                      <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-ink">
                        {r.kindLabel}
                        {!r.counted && <Chip tone="danger">Not counted</Chip>}
                      </p>
                      <p className="mt-1 text-[14px] leading-[22px] text-ink-2">{r.proves}</p>
                      <p className="mt-1.5 text-[13px] text-ink-3">{day(r.at)} · vouched for by {AUTHORITY_LABEL[r.authority] ?? r.authority}{r.sourceRef && r.sourceRef !== "self" ? ` · ${r.sourceRef}` : ""}</p>
                      {!r.counted && <p className="mt-1 text-[13px] text-danger">The recorder has no authority to vouch for this kind of evidence, so it does not raise any level.</p>}
                    </li>
                  ))}
                </ul>
              )}
              {e.claimedOnly && gap?.verifyWith && (
                <div>
                  <p className="text-[15px] font-semibold text-ink">Claimed: what would verify it</p>
                  <ul className="mt-1.5 list-disc pl-5 text-[15px] leading-6 text-ink-2">{gap.verifyWith.map((v) => <li key={v}>{v}</li>)}</ul>
                </div>
              )}
              {gap?.canDeclare && <DeclareForm skill={e.skill} name={e.skillName} />}
            </div>
          </details>
        );
      })}
      {p.otherEvidence.length > 0 && (
        <div className="rounded-lg bg-surface-2 px-5 py-4">
          <h3 className="text-[16px] font-semibold text-ink">Evidence on skills this role does not ask for</h3>
          <p className="mt-1 text-[14px] leading-[22px] text-ink-3">It is recorded and stays yours. It does not count toward this role.</p>
          <ul className="mt-2 flex flex-col gap-1 text-[15px] leading-6 text-ink-2">
            {p.otherEvidence.map((o) => <li key={o.skill}>{o.skillName}: {o.levelLabel} ({o.kinds.join(", ")})</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
