import { liveSwitch } from "@/lib/discovery/flags";
import { submitIndexNow } from "@/lib/discovery/indexnow";
import { supabaseSubmissionStore } from "@/lib/discovery/indexnow-store";
import { getPublicIndex } from "@/lib/discovery/public-index";
import { cronSecretOk } from "@/lib/growth/auth";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

/**
 * Submits new or meaningfully changed canonical URLs to IndexNow (Bing, Yandex and other participants; NOT Google).
 * Called on a schedule by Supabase pg_cron with the CRON_SECRET bearer token, like /api/cron/<job>. Idempotent: a repeat
 * run with no change submits nothing. Answers 404 to anyone without the secret.
 */
export async function POST(request: Request) {
  if (!cronSecretOk(request.headers.get("authorization"))) return new Response("Not found", { status: 404 }); // constant time (PUB-02)
  try {
    const result = await submitIndexNow({ index: await getPublicIndex(), isLive: liveSwitch(), store: supabaseSubmissionStore(), key: process.env.INDEXNOW_KEY });
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return Response.json({ status: "failed", detail: error instanceof Error ? error.message : "unknown error" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
