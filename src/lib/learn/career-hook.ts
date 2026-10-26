import { fire, subscribe, type EvidenceListener } from "@/lib/bridge/hooks";
import { loadEvidence, recordEvidence } from "@/lib/career/evidence-server";
import { skillState } from "@/domain/career/evidence";
import type { EvidenceRecord, Level } from "@/domain/career/types";
import type { EvidenceIntent } from "@/domain/learn/completion";
import type { EvidenceChange, EvidenceRecorder } from "./types";

/**
 * The career feedback loop (M14.7). Learning events become ledger evidence ONLY through recordEvidence (authority "system"), and only
 * the two kinds Learn owns: lesson_completed and assessment_passed. The hook reports what changed for each skill, computed from the
 * ledger itself before and after, so a caller can show "Learning -> Assessed" without keeping a parallel record.
 *
 * After a write that created NEW rows, the "learn" evidence channel fires (src/lib/bridge/hooks.ts), the same way Mastery's channel does,
 * so one registered listener (registerEvidenceHooks) recomputes readiness for every way evidence can change.
 */
export function levelsFor(records: EvidenceRecord[], skills: string[]): Record<string, Level> {
  return Object.fromEntries(skills.map((s) => [s, skillState(s, records).level]));
}

export function diffLevels(intents: EvidenceIntent[], wrote: boolean[], before: Record<string, Level>, after: Record<string, Level>): EvidenceChange[] {
  return intents.map((it, k) => ({ skill: it.skill, kind: it.kind, recorded: wrote[k] === true, before: before[it.skill] ?? "unknown", after: after[it.skill] ?? "unknown" }));
}

/** Register a listener that runs after Learn wrote NEW evidence. Same semantics as Mastery's onMasteryEvidenceChanged. */
export const onLearnEvidenceChanged = (fn: EvidenceListener): (() => void) => subscribe("learn", fn);

export interface LedgerPorts {
  load: typeof loadEvidence;
  write: typeof recordEvidence;
  /** Called with the skills that gained a new row. Failures are swallowed: the evidence is already stored. */
  changed: (userId: string, skills: string[]) => Promise<void>;
}

export function makeLedgerRecorder(ports: LedgerPorts): EvidenceRecorder {
  return {
    async record(userId, intents) {
      if (!intents.length) return [];
      const skills = [...new Set(intents.map((i) => i.skill))];
      const before = levelsFor(await ports.load(userId), skills);
      const wrote: boolean[] = [];
      for (const it of intents) {
        wrote.push(
          await ports.write({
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
      const after = levelsFor(await ports.load(userId), skills);
      const changes = diffLevels(intents, wrote, before, after);
      const fresh = [...new Set(changes.filter((c) => c.recorded).map((c) => c.skill))];
      if (fresh.length) await ports.changed(userId, fresh).catch(() => undefined);
      return changes;
    },
  };
}

export const ledgerRecorder: EvidenceRecorder = makeLedgerRecorder({ load: loadEvidence, write: recordEvidence, changed: (userId, skills) => fire("learn", userId, skills) });
