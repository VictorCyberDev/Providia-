import { briefingHtml } from "@/domain/briefing/compile";
import { SITE_URL } from "@/lib/config";
import { buildBriefing } from "@/lib/briefing/server";
import { cronSecretOk } from "@/lib/growth/auth";
import { sendEmail } from "@/lib/notify";
import { call, leadsRpc } from "@/lib/partners/rpc";

/**
 * Owner briefing jobs, called by Supabase pg_cron with the CRON_SECRET bearer (migration 0114). They send NOTHING unless BRIEFING_SEND=1 and
 * OWNER_EMAIL is set; without that they only record what they would have sent (a dry run) so the quiet-period logic can be observed first.
 *   daily:   one short email at 08:35 Lagos time
 *   urgent:  hourly; sends only problems not already alerted in the last 24 hours
 */
export const maxDuration = 60;
export const dynamic = "force-dynamic";

async function run(request: Request, { params }: { params: Promise<{ job: string }> }) {
  if (!cronSecretOk(request.headers.get("authorization"))) return new Response("Not found", { status: 404 });
  const { job } = await params;
  if (job !== "daily" && job !== "urgent") return new Response("Not found", { status: 404 });
  const rpc = await leadsRpc();
  const live = process.env.BRIEFING_SEND === "1" && Boolean(process.env.OWNER_EMAIL);
  const dry = !live;
  const b = await buildBriefing(rpc);
  const today = b.asOf.slice(0, 10);
  let send = false;
  let items = b;

  if (job === "daily") {
    send = await call<boolean>(rpc, "briefing_claim", { p_kind: "daily", p_key: `daily:${today}`, p_quiet_hours: 20, p_dry: dry });
  } else {
    const fresh = [];
    for (const it of b.urgent) if (await call<boolean>(rpc, "briefing_claim", { p_kind: "urgent", p_key: it.key.slice(0, 120), p_quiet_hours: 24, p_dry: dry })) fresh.push(it);
    items = { ...b, urgent: fresh };
    send = fresh.length > 0;
  }

  let sent = false;
  if (send && live) {
    const subject = job === "daily" ? `Providia daily briefing${b.urgent.length ? " (needs you)" : ""}` : `Providia: ${items.urgent.length} thing${items.urgent.length === 1 ? "" : "s"} need you now`;
    sent = await sendEmail({ from: "Providia alerts <alerts@providia.app>", to: process.env.OWNER_EMAIL!, subject, html: briefingHtml(items, SITE_URL, job) });
  }
  return Response.json({ ok: true, job, mode: live ? "live" : "dry_run", wouldSend: send, sent, urgent: items.urgent.length, daily: items.daily.length }, { headers: { "Cache-Control": "no-store" } });
}
export { run as GET, run as POST };
