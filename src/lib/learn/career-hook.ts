import { loadEvidence, recordEvidence } from "@/lib/career/evidence-server";
import { skillState } from "@/domain/career/evidence";
import type { EvidenceRecord, Level } from "@/domain/career/types";
import type { EvidenceIntent } from "@/domain/learn/completion";
import type { EvidenceChange, EvidenceRecorder } from "./types";

/**
 * The career feedback loop (M14.7). Learning events become ledger evidence ONLY through recordEvidence (authority "system"), and only
 * the two kinds Learn owns: lesson_completed and assessment_passed. The hook reports what changed for each skill, computed from the
 * ledger itself before and after, so a caller can show "Learning -> Assessed" without keeping a parallel record.
 */
export function levelsFor(records: EvidenceRecord[], skills: string[]): Record<string, Level> {
  return Object.fromEntries(skills.map((s) => [s, skillState(s, records).level]));
}

export function diffLevels(intents: EvidenceIntent[], wrote: boolean[], before: Record<string, Level>, after: Record<string, Level>): EvidenceChange[] {
  return intents.map((it, k) => ({ skill: it.skill, kind: it.kind, recorded: wrote[k] === true, before: before[it.skill] ?? "unknown", after: after[it.skill] ?? "unknown" }));
}

export const ledgerRecorder: EvidenceRecorder = {
  async record(userId, intents) {
    if (!intents.length) return [];
    const skills = [...new Set(intents.map((i) => i.skill))];
    const before = levelsFor(await loadEvidence(userId), skills);
    const wrote: boolean[] = [];
    for (const it of intents) {
      wrote.push(
        await recordEvidence({
          userId,
          skill: it.skill,
          kind: it.kind,
          authority: "system",
          sourceRef: it.sourceRef,
          courseSlug: it.courseSlug,
          courseVersion: it.courseVersion,
          ...(it.score !== undefined ? { score: it.score } : {}),
        }),
      );
    }
    const after = levelsFor(await loadEvidence(userId), skills);
    return diffLevels(intents, wrote, before, after);
  },
};
