import { publicRpc } from "@/lib/experiments/db";
import { handlePublicEvent } from "@/lib/experiments/public";

/**
 * Client-observable metric events (M28), e.g. { experiment, metric: "signup_started" }. Stored only for a subject who was
 * exposed and only for a metric the experiment declared. Server-side metrics (unsubscribes, reports) use `logMetric` in code.
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handlePublicEvent(request, "metric", {
    rpc: await publicRpc(),
    getUserId: async () => {
      const { userFromRequest } = await import("@/lib/supabase/server");
      const who = await userFromRequest(request);
      return who?.user.id ?? null;
    },
  });
}
