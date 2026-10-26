import { publicRpc } from "@/lib/experiments/db";
import { handlePublicEvent } from "@/lib/experiments/public";

/**
 * Exposure logging (M28). Called by <ExposureBeacon> only after a variant has actually been rendered. The body is
 * { experiment }: the subject comes from the first-party cookie or session, the variant is recomputed here. Idempotent.
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handlePublicEvent(request, "exposure", {
    rpc: await publicRpc(),
    getUserId: async () => {
      const { userFromRequest } = await import("@/lib/supabase/server");
      const who = await userFromRequest(request);
      return who?.user.id ?? null;
    },
  });
}
