import "server-only";
import { adminDb } from "@/lib/collector/db";
import { scholarshipPilotRecheckDate } from "./managed-scholarship-freshness.mjs";

export async function applicationSourceRecheckDate({
  slug, deadline, lastVerified,
}: { slug: string; deadline: string; lastVerified: string }): Promise<string | null> {
  return scholarshipPilotRecheckDate({
    slug, deadline, approvedCheckDate: lastVerified, env: process.env,
    // The default-off gate runs before constructing a privileged client or calling the RPC.
    lookup: async (cycleSlug) => {
      const { data, error } = await adminDb()
        .rpc("managed_scholarship_freshness_v1", { p_slug: cycleSlug })
        .abortSignal(AbortSignal.timeout(1_500));
      return error ? null : data;
    },
  });
}
