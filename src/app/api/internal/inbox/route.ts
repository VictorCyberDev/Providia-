import { emailOwner } from "@/lib/notify";

/** Called by the database (trigger on public.inbox) for every new support message or report. */
export const dynamic = "force-dynamic";

const LABEL: Record<string, string> = {
  support: "Support message",
  "privacy-complaint": "Privacy complaint (reply within 30 days)",
  "scam-report": "Scam report",
  "listing-report": "Listing report",
};

export async function POST(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return new Response("Not found", { status: 404 });
  const row = (await request.json().catch(() => null)) as { id?: number; kind?: string; body?: string; reference?: string; email?: string; created_at?: string } | null;
  if (!row?.kind) return new Response("Bad request", { status: 400 });
  const ok = await emailOwner(
    `${LABEL[row.kind] ?? row.kind}${row.reference ? ` · ${row.reference}` : ""}`,
    [
      ["Type", LABEL[row.kind] ?? row.kind],
      ["From", row.email ?? "not given (signed-out or no email)"],
      ["Reference", row.reference],
      ["Message", row.body],
      ["Received", row.created_at],
      ["Reply", row.email ? "Reply to this email to answer them directly." : null],
    ],
    row.email,
  );
  return Response.json({ ok });
}
