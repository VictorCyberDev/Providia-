import { cronSecretOk } from "@/lib/growth/auth";
import { runLifecycleCycle } from "@/lib/growth-os/lifecycle-delivery";

/**
 * Compatibility endpoint for the existing Supabase pg_cron job lifecycle-messages.
 * Keep this explicit route separate from the legacy collector dispatcher at /api/cron/[job].
 */
export const maxDuration = 300;
export const dynamic = "force-dynamic";

async function run(request: Request) {
  if (!cronSecretOk(request.headers.get("authorization"))) return new Response("Not found", { status: 404 });
  const started = Date.now();
  try {
    const result = await runLifecycleCycle();
    return Response.json(
      { job: "lifecycle", ms: Date.now() - started, result },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("lifecycle cron failed", error instanceof Error ? error.message.slice(0, 200) : "unknown");
    return Response.json(
      { job: "lifecycle", error: "failed" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export const GET = run;
export const POST = run;
