import { z } from "zod";

/**
 * Editorial actions of the sources console (M12). Each one is a thin, validated, idempotent wrapper over a service-role SQL
 * function that already records the actor and writes the audit row (0043, 0097). Nothing here edits a listing fact, verifies a
 * cycle or writes evidence except through those functions.
 *
 * Idempotent: the current state is read first; repeating an action that already holds answers "already" and writes nothing
 * (so no second audit row). The admin check and the actor come from the route (adminOnly); this module never sees a request.
 *
 * The store is an interface so every rule is tested without a database.
 */

const id = z.number().int().positive().max(2_147_483_647);
const note = z.string().trim().min(3, "write a short note").max(1000);
const providerId = z.string().regex(/^provider:[a-z0-9]+(?:[-:][a-z0-9]+)*$/, "not a provider").max(120);

export const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("clear_flag"), flagId: id, note }).strict(),
  z.object({ action: z.literal("set_domain_verification"), domainId: id, state: z.enum(["verified", "rejected", "unverified"]), basis: z.string().trim().max(1000).optional() }).strict(),
  z.object({ action: z.literal("review_correction"), correctionId: id, to: z.enum(["under_review", "accepted", "rejected", "withdrawn"]), note: z.string().trim().max(1000).optional() }).strict(),
  z.object({ action: z.literal("apply_correction"), correctionId: id, sourceId: id, snapshotId: id.optional(), note }).strict(),
  z.object({ action: z.literal("set_ownership"), sourceId: id, providerId, relation: z.enum(["owner", "delegated", "aggregator", "third_party"]), basis: note }).strict(),
]);
export type AdminAction = z.infer<typeof actionSchema>;

export interface AdminStore {
  flag(id: number): Promise<{ flag_state: string } | null>;
  domain(id: number): Promise<{ verification_state: string } | null>;
  correction(id: number): Promise<{ state: string; cycle_id: string | null } | null>;
  /** True when an 'applied' audit row exists for the correction. */
  applied(correctionId: number): Promise<boolean>;
  ownership(sourceId: number): Promise<{ provider_id: string; relation: string } | null>;
  /** Calls a service-role function. Throws an Error whose message is the database's. */
  rpc(fn: string, args: Record<string, unknown>): Promise<unknown>;
}

export type ActionResult = { status: 200 | 400 | 401 | 404 | 409 | 422 | 503; body: Record<string, unknown> };

const TRANSITIONS: Record<string, string[]> = { submitted: ["under_review", "rejected", "withdrawn"], under_review: ["accepted", "rejected", "withdrawn"], accepted: [], rejected: [], withdrawn: [] };

const done = (extra: Record<string, unknown> = {}): ActionResult => ({ status: 200, body: { ok: true, outcome: "done", ...extra } });
const already = (extra: Record<string, unknown> = {}): ActionResult => ({ status: 200, body: { ok: true, outcome: "already", ...extra } });
const missing = (what: string): ActionResult => ({ status: 404, body: { ok: false, error: "not_found", what } });

/** SQL guard messages -> a stable error code. The database text itself is never returned. */
function mapError(e: unknown): ActionResult {
  const msg = e instanceof Error ? e.message : "";
  if (/Unknown (correction|source|provider|provider domain|fact flag)/i.test(msg)) return { status: 404, body: { ok: false, error: "not_found" } };
  if (/invalid correction transition|decided correction|can only be cleared once|only an accepted correction/i.test(msg)) return { status: 409, body: { ok: false, error: "conflict" } };
  if (/owner requires/i.test(msg)) return { status: 422, body: { ok: false, error: "owner_needs_verified_domain" } };
  if (/does not belong|official source|names no listing|needs an|needs a|requires|one_verified_owner|unique/i.test(msg)) return { status: 422, body: { ok: false, error: "refused" } };
  console.error("sources admin action failed", msg.slice(0, 200));
  return { status: 503, body: { ok: false, error: "unavailable" } };
}

export async function runAdminAction(store: AdminStore, actorUserId: string | null, body: unknown): Promise<ActionResult> {
  if (!actorUserId) return { status: 401, body: { ok: false, error: "unauthorized" } };
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) return { status: 400, body: { ok: false, error: "invalid", problems: parsed.error.issues.map((i) => ({ field: i.path.join(".") || "body", message: i.message })) } };
  const a = parsed.data;
  const actor = `admin:${actorUserId}`;

  try {
    switch (a.action) {
      case "clear_flag": {
        const f = await store.flag(a.flagId);
        if (!f) return missing("flag");
        if (f.flag_state === "cleared") return already();
        await store.rpc("source_clear_fact_flag", { p_flag_id: a.flagId, p_actor_ref: actor, p_note: a.note });
        return done();
      }
      case "set_domain_verification": {
        if (a.state !== "unverified" && !(a.basis && a.basis.length >= 5)) return { status: 400, body: { ok: false, error: "invalid", problems: [{ field: "basis", message: "state the basis for this decision" }] } };
        const d = await store.domain(a.domainId);
        if (!d) return missing("domain");
        if (d.verification_state === a.state) return already();
        await store.rpc("source_set_domain_verification", { p_domain_id: a.domainId, p_state: a.state, p_actor_ref: actor, p_basis: a.basis ?? null });
        return done();
      }
      case "review_correction": {
        const needsNote = a.to === "accepted" || a.to === "rejected";
        if (needsNote && !(a.note && a.note.length >= 3)) return { status: 400, body: { ok: false, error: "invalid", problems: [{ field: "note", message: "a decision needs a note" }] } };
        const c = await store.correction(a.correctionId);
        if (!c) return missing("correction");
        if (c.state === a.to) return already();
        if (!(TRANSITIONS[c.state] ?? []).includes(a.to)) return { status: 409, body: { ok: false, error: "conflict", from: c.state, to: a.to } };
        const flag = await store.rpc("source_review_correction", { p_correction_id: a.correctionId, p_to_state: a.to, p_actor_ref: actor, p_note: a.note ?? null });
        return done({ flagOpened: flag != null });
      }
      case "apply_correction": {
        const c = await store.correction(a.correctionId);
        if (!c) return missing("correction");
        const wasApplied = await store.applied(a.correctionId);
        if (!wasApplied && c.state !== "accepted") return { status: 409, body: { ok: false, error: "conflict", from: c.state } };
        const evidenceId = await store.rpc("provenance_apply_correction", { p_correction_id: a.correctionId, p_source_id: a.sourceId, p_snapshot_id: a.snapshotId ?? null, p_actor_ref: actor, p_note: a.note });
        return (wasApplied ? already : done)({ evidenceId });
      }
      case "set_ownership": {
        const o = await store.ownership(a.sourceId);
        if (o && o.provider_id === a.providerId && o.relation === a.relation) return already();
        await store.rpc("source_set_ownership", { p_source_id: a.sourceId, p_provider_id: a.providerId, p_relation: a.relation, p_actor_ref: actor, p_basis: a.basis });
        return done();
      }
    }
  } catch (e) {
    return mapError(e);
  }
}
