import { z } from "zod";
import { adminOnly, noStore } from "@/lib/admin-server";

/**
 * M00 editorial quarantine. The caller must be a confirmed allowlisted admin.
 * Only the service-role RPC may transition status; this route never writes
 * collector tables or evidence directly. The database owns the immutable log.
 */
export const dynamic = "force-dynamic";

const Decision = z.object({
  slug: z.string().max(200).regex(/^[a-z0-9-]+$/),
  action: z.enum(["quarantine", "clear"]),
  reasonCode: z.enum(["source_cycle_mismatch", "deadline_mismatch", "source_unavailable", "misleading_claim", "other_editorial"]),
  evidenceUrl: z.string().max(2048).url().refine((url) => url.startsWith("https://"), "HTTPS evidence required"),
  note: z.string().trim().min(20).max(4000),
}).strict();

export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const slug = new URL(request.url).searchParams.get("slug");
  if (slug && !/^[a-z0-9-]{1,200}$/.test(slug))
    return Response.json({ reason: "bad-request" }, { status: 400, headers: noStore });

  const casesQuery = g.db.from("collector_quarantine_cases")
    .select("slug,state,reason_code,opened_by,opened_at,opened_evidence_url,opened_note,cleared_by,cleared_at,cleared_evidence_url,cleared_note");
  const eventsQuery = g.db.from("collector_quarantine_events")
    .select("slug,action,actor_ref,reason_code,note,evidence_url,status_before,status_after,record_hash,at");

  const [cases, events] = await Promise.all([
    (slug ? casesQuery.eq("slug", slug) : casesQuery).order("updated_at", { ascending: false }).limit(100),
    (slug ? eventsQuery.eq("slug", slug) : eventsQuery).order("at", { ascending: false }).limit(200),
  ]);
  if (cases.error || events.error)
    return Response.json({ reason: "editorial-quarantine-unavailable", migrationPending: true }, { status: 503, headers: noStore });
  return Response.json({ cases: cases.data ?? [], events: events.data ?? [] }, { headers: noStore });
}

export async function POST(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const actor = g.userId;
  if (!actor) return Response.json({ reason: "admin-identity-required" }, { status: 403, headers: noStore });

  const input = Decision.safeParse(await request.json().catch(() => null));
  if (!input.success)
    return Response.json({ reason: "invalid-editorial-decision" }, { status: 400, headers: noStore });

  const b = input.data;
  const { data, error } = await g.db.rpc("collector_quarantine_decide", {
    p_slug: b.slug, p_action: b.action, p_actor_ref: `admin:${actor}`,
    p_reason_code: b.reasonCode, p_evidence_url: b.evidenceUrl,
    p_note: b.note,
  });
  if (error) {
    const match = /collector:([a-z_]+)/.exec(error.message);
    return Response.json({ reason: match?.[1] ?? "editorial-quarantine-unavailable" },
      { status: match ? 409 : 503, headers: noStore });
  }
  return Response.json({ ok: true, result: data }, { headers: noStore });
}
