import { getRuntimeOpportunities } from "@/data/runtime";
import { adminDb } from "@/lib/collector/db";
import { SITE_URL } from "@/lib/config";
import { handleMcp, type McpData } from "@/lib/mcp/server";

/**
 * Providia remote MCP endpoint (https://providia.app/api/mcp). Public, read-only, stateless. See src/lib/mcp/server.ts for the protocol rules.
 * Only the tool name, whether it succeeded and a coarse platform label are recorded (mcp_events): never arguments or conversation text.
 */
export const dynamic = "force-dynamic";

const lower = (h: Headers) => Object.fromEntries([...h.entries()].map(([k, v]) => [k.toLowerCase(), v]));

async function handle(request: Request) {
  const opportunities = await getRuntimeOpportunities();
  const data: McpData = { list: () => opportunities, today: () => new Date().toISOString().slice(0, 10), site: SITE_URL };
  const body = request.method === "POST" ? await request.json().catch(() => null) : null;
  const r = handleMcp({ method: request.method, headers: lower(request.headers), body }, data, (e) => {
    if (!process.env.SUPABASE_SECRET_KEY) return;
    void Promise.resolve(adminDb().from("mcp_events").insert({ tool: e.tool, ok: e.ok, platform: e.platform })).catch(() => {});
  });
  return new Response(r.body ? JSON.stringify(r.body) : null, { status: r.status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...r.headers } });
}
export const POST = handle;
export const GET = handle;
export const DELETE = handle;
