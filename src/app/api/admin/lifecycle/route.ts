import { adminOnly, noStore } from "@/lib/admin-server";
import { lifecycleSnapshot } from "@/lib/growth-os/lifecycle-delivery";

export const dynamic = "force-dynamic";

/**
 * Canonical lifecycle segmentation/communication view. Actual delivery is
 * durable and happens through lifecycle_message_queue + the cron worker.
 */
export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const snapshot = await lifecycleSnapshot(g.db);
  return Response.json({
    total: snapshot.total,
    optOuts: snapshot.optOuts,
    segments: snapshot.segments,
    note: "Counts are consent-, cooldown- and deliverability-aware. Sending is performed by the durable lifecycle queue worker.",
  }, { headers: noStore });
}
