import { adminDb } from "@/lib/collector/db";
import { ALLOWED_AUTHORITY, isValidRecord } from "@/domain/career/evidence";
import type { EvidenceAuthority, EvidenceKind, EvidenceRecord } from "@/domain/career/types";

/**
 * Server-only access to the learner evidence ledger (migration 0045). The ONLY way evidence is created.
 * Callers pass the learner id they already authenticated; nothing here trusts a client-supplied authority.
 */
export interface RecordEvidenceInput {
  userId: string;
  skill: string;
  kind: Exclude<EvidenceKind, "self_declared">;
  authority: EvidenceAuthority;
  sourceRef: string;
  courseSlug?: string;
  courseVersion?: string;
  score?: number;
  metadata?: Record<string, unknown>;
}

/** Returns true when a new row was written, false when the same evidence already existed. Throws on invalid input. */
export async function recordEvidence(input: RecordEvidenceInput): Promise<boolean> {
  if (!ALLOWED_AUTHORITY[input.kind]?.includes(input.authority)) throw new Error(`authority ${input.authority} cannot vouch for ${input.kind}`);
  if (!/^[a-z]+\.[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.skill)) throw new Error("bad skill id");
  const { data, error } = await adminDb().rpc("record_learner_evidence", {
    p_user: input.userId,
    p_skill: input.skill,
    p_kind: input.kind,
    p_authority: input.authority,
    p_source_ref: input.sourceRef,
    p_course_slug: input.courseSlug ?? null,
    p_course_version: input.courseVersion ?? null,
    p_score: input.score ?? null,
    p_metadata: input.metadata ?? {},
  });
  if (error) throw new Error(`evidence write failed: ${error.message}`);
  return data !== null;
}

/** All valid evidence for one learner, oldest first. Invalid rows (which the database should never hold) are dropped. */
export async function loadEvidence(userId: string): Promise<EvidenceRecord[]> {
  const { data, error } = await adminDb().from("learner_evidence").select("id, skill, kind, authority, at, source_ref").eq("user_id", userId).order("at", { ascending: true }).limit(5000);
  if (error) throw new Error(`evidence read failed: ${error.message}`);
  return (data ?? []).map((r) => ({ id: r.id as string, skill: r.skill as string, kind: r.kind as EvidenceKind, authority: r.authority as EvidenceAuthority, at: r.at as string, sourceRef: (r.source_ref as string | null) ?? undefined })).filter(isValidRecord);
}
