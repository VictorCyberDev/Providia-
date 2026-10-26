"use client";
import { useState } from "react";
import { useAdmin } from "@/lib/adminApi";
import { authHeader } from "@/lib/supabase/client";
import type { QueueItem } from "@/lib/leads/service";
import { Panel } from "./Panel";

interface LeadsResponse {
  ok: boolean;
  queue: QueueItem[];
  log: Array<{ outreachId: string; providerName: string; utility: string | null; status: string; dispatch: string | null; sentAt: string | null; repliedAt: string | null; at: string; followUpDue: boolean }>;
  pipeline: Record<string, number | Record<string, number>>;
}

const STATES: Array<{ id: QueueItem["state"]; title: string; help: string }> = [
  { id: "qualified", title: "Qualified", help: "Passed every check. Each one shows what we offer, what we ask, and why this provider." },
  { id: "needs_research", title: "Needs research", help: "Something is missing, usually an official contact. Nothing is drafted until it is fixed." },
  { id: "not_now", title: "Not now", help: "Not enough evidence, or a wait is in effect. Re-assessed when facts change." },
  { id: "not_a_fit", title: "Not a fit", help: "Nothing real to offer, not our audience, or they asked us not to contact them." },
];

async function send(path: string, body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeader()) }, body: JSON.stringify(body) }).catch(() => null);
  const data = ((await res?.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  return { ok: !!res?.ok, data };
}

const ERRORS: Record<string, string> = {
  dossier_not_qualified: "This lead is no longer qualified, so nothing can be drafted or approved.",
  dossier_stale: "The assessment is older than 14 days. Assess again first.",
  dossier_required: "A qualified assessment is required first.",
  outreach_already_open: "There is already an open message for this provider.",
  content_changed: "The text changed since you read it. Reload and review again.",
  use_lead_dossier: "Drafts now start from a qualified lead.",
};
const explain = (d: Record<string, unknown>) => { const e = String(d.error ?? ""); const code = /(?:partners|growth|leads):([a-z_]+)/.exec(e)?.[1] ?? e; return ERRORS[code] ?? (code ? `Not allowed: ${code.replaceAll("_", " ")}` : "That did not work. Try again."); };

function Why({ item }: { item: QueueItem }) {
  return (
    <details className="rounded-md bg-surface-2 p-3 text-[14px]">
      <summary className="cursor-pointer font-semibold text-ink">Why this result: the evidence and checks</summary>
      <table className="mt-3 w-full text-left text-[13px]">
        <caption className="mb-1 text-left font-semibold text-ink-3">Checks</caption>
        <thead><tr><th scope="col" className="py-1 pr-2">Check</th><th scope="col" className="py-1 pr-2">Result</th><th scope="col" className="py-1 pr-2 text-right">Points</th><th scope="col" className="py-1">Note</th></tr></thead>
        <tbody>
          {item.criteria.map((c) => (
            <tr key={c.id} className="align-top"><th scope="row" className="py-1 pr-2 font-normal">{c.label}</th><td className="py-1 pr-2 font-semibold">{c.result}</td><td className="tabular py-1 pr-2 text-right">{c.max ? `${c.points} / ${c.max}` : "gate"}</td><td className="py-1 text-ink-3">{c.note}</td></tr>
          ))}
        </tbody>
      </table>
      <table className="mt-3 w-full text-left text-[13px]">
        <caption className="mb-1 text-left font-semibold text-ink-3">Facts used</caption>
        <tbody>{item.evidence.map((e) => <tr key={e.key}><th scope="row" className="py-0.5 pr-2 font-normal">{e.label}</th><td className="py-0.5 pr-2">{e.value === null ? "unknown" : String(e.value)}</td><td className="py-0.5 text-ink-3">{e.source}</td></tr>)}</tbody>
      </table>
      {item.questions.length > 0 && (<><p className="mt-3 font-semibold">What we do not know yet</p><ul className="list-disc pl-5">{item.questions.map((q) => <li key={q}>{q}</li>)}</ul></>)}
    </details>
  );
}

function Plan({ item }: { item: QueueItem }) {
  const c = item.conversion;
  if (!c) return null;
  return (
    <dl className="grid gap-x-4 gap-y-1 text-[14px] sm:grid-cols-[150px_1fr]">
      <dt className="font-semibold text-ink-3">What we offer</dt><dd>{item.offer?.replaceAll("_", " ")}</dd>
      <dt className="font-semibold text-ink-3">What we ask</dt><dd>{c.ask}</dd>
      <dt className="font-semibold text-ink-3">Goal</dt><dd>{c.goal}</dd>
      <dt className="font-semibold text-ink-3">Success looks like</dt><dd>{c.successSignal}</dd>
      <dt className="font-semibold text-ink-3">Why them</dt><dd>{c.rationale}</dd>
      <dt className="font-semibold text-ink-3">Follow-up</dt><dd>At most {c.followUp.max} after {c.followUp.afterDays} days with no reply, then we stop.</dd>
    </dl>
  );
}

const btn = "inline-flex min-h-11 items-center rounded-md bg-accent px-4 text-[14px] font-semibold text-white disabled:opacity-50";
const btn2 = "inline-flex min-h-11 items-center rounded-md border border-line px-4 text-[14px] font-semibold text-ink disabled:opacity-50";


function RecordContact({ providerId, busy, onSubmit }: { providerId: string; busy: boolean; onSubmit: (b: Record<string, string>) => void }) {
  const [v, setV] = useState({ domain: "", basis: "", kind: "email", value: "", sourceUrl: "" });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));
  const field = "min-h-11 w-full rounded-md border border-line bg-surface px-3 text-[14px]";
  return (
    <details className="rounded-md bg-surface-2 p-3 text-[14px]">
      <summary className="min-h-11 cursor-pointer py-2 font-semibold text-accent-soft-ink">Record the official contact you found</summary>
      <p className="mt-2 text-ink-3">Only use details published on the provider’s own website. Never a bought list, never a guessed address. Saying the domain is verified is your decision and is recorded under your name.</p>
      <form className="mt-3 grid gap-3" onSubmit={(e) => { e.preventDefault(); onSubmit({ ...v, providerId }); }}>
        <label className="grid gap-1">Official website domain (for example example.org)<input className={field} value={v.domain} onChange={set("domain")} required inputMode="url" autoCapitalize="none" /></label>
        <label className="grid gap-1">How you checked it is theirs (at least 15 characters)<textarea className={field} value={v.basis} onChange={set("basis")} required minLength={15} rows={2} /></label>
        <label className="grid gap-1">Contact type<select className={field} value={v.kind} onChange={set("kind")}><option value="email">Email</option><option value="form_url">Contact form</option><option value="phone">Phone</option></select></label>
        <label className="grid gap-1">Partnership contact (email address, form link or phone)<input className={field} value={v.value} onChange={set("value")} required autoCapitalize="none" /></label>
        <label className="grid gap-1">Page on their site where you found it (https)<input className={field} value={v.sourceUrl} onChange={set("sourceUrl")} required inputMode="url" autoCapitalize="none" /></label>
        <button type="submit" className={btn} disabled={busy}>Save and assess again</button>
      </form>
    </details>
  );
}

/** Admin › Leads: who is worth contacting and why, the exact text for you to approve, and how every message went. Drafts only; nothing is sent without you. */
export function LeadsAdmin() {
  const { data, state, reload } = useAdmin<LeadsResponse>("/api/admin/leads");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [bundle, setBundle] = useState<{ id: string; text: string } | null>(null);

  async function act(key: string, run: () => Promise<{ ok: boolean; data: Record<string, unknown> }>, done: string) {
    setBusy(key);
    setNote(null);
    const r = await run();
    setNote(r.ok ? done : explain(r.data));
    setBusy(null);
    if (r.ok) reload();
    return r;
  }

  const p = data?.pipeline ?? {};
  const num = (k: string) => Number(p[k] ?? 0);
  const by = (data?.queue ?? []).reduce<Record<string, QueueItem[]>>((m, x) => ((m[x.state] ??= []).push(x), m), {});

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-[28px] font-[720] leading-[34px] tracking-[-0.03em] text-ink">Leads</h1>
        <p className="mt-1 max-w-[70ch] text-[15px] text-ink-3">
          A provider is only drafted for when it is qualified: real verified opportunities for our audience, an official contact, interest from applicants, and a clear offer and ask. The assistant writes drafts only. You approve the exact text and send it yourself.
        </p>
      </header>

      {state === "offline" && <p className="rounded-md bg-surface-2 px-4 py-3 text-[14px] text-ink-3">Leads appear when the site is connected to Supabase.</p>}
      {state === "error" && <p className="rounded-md bg-warning-soft px-4 py-3 text-[14px] text-warning">Could not load leads. If the database changes for leads have not been applied yet, that is why.</p>}
      {note && <p role="status" className="rounded-md bg-surface-2 px-4 py-3 text-[14px] text-ink">{note}</p>}

      {data && (
        <>
          <Panel id="pipeline" title="Pipeline" meta="Counts of where things stand today."
            action={<button className={btn} disabled={busy !== null} onClick={() => act("all", () => send("/api/admin/leads", { action: "assess_all" }), "Assessment finished.")}>{busy === "all" ? "Assessing…" : "Assess all providers"}</button>}>
            <dl className="grid grid-cols-2 gap-3 text-[14px] sm:grid-cols-4">
              {([["Qualified, no draft", "qualifiedUndrafted"], ["Drafts to approve", "draftsAwaitingApproval"], ["Approved, not sent", "approvedNotSent"], ["Sent, waiting", "sentAwaitingReply"], ["Follow-ups due", "followUpsDue"], ["Replies (30 days)", "replies30d"], ["Agreed (30 days)", "agreed30d"], ["Declined (30 days)", "declined30d"]] as const).map(([l, k]) => (
                <div key={k} className="rounded-md bg-surface-2 p-3"><dt className="text-ink-3">{l}</dt><dd className="tabular text-[22px] font-bold text-ink">{num(k)}</dd></div>
              ))}
            </dl>
          </Panel>

          {STATES.map((s) => {
            const items = by[s.id] ?? [];
            const body = items.length === 0 ? <p className="text-[14px] text-ink-3">None right now.</p> : (
              <ul className="flex flex-col gap-4">
                {items.map((item) => {
                  const o = item.outreach;
                  return (
                    <li key={item.dossierId} className="flex flex-col gap-3 rounded-md border border-line p-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="text-[16px] font-bold text-ink">{item.providerName}</h3>
                        <p className="tabular text-[13px] text-ink-3">Evidence score {item.score} / 100 · assessed {new Date(item.assessedAt).toLocaleDateString("en-GB")}</p>
                      </div>
                      <p className="text-[14px] text-ink-2">{item.reason}</p>
                      <Plan item={item} />
                      <Why item={item} />
                      {item.state === "needs_research" && (
                        <RecordContact providerId={item.providerId} busy={busy !== null} onSubmit={async (b) => { const r = await act(item.providerId, () => send("/api/admin/leads", { action: "record_contact", ...b }), "Saved. Assessing again…"); if (r.ok) await act(item.providerId, () => send("/api/admin/leads", { action: "assess", providerId: item.providerId }), "Saved and assessed again."); else setNote(r.data.detail ? `Not accepted: ${String(r.data.detail)}` : explain(r.data)); }} />
                      )}
                      <div className="flex flex-wrap gap-2">
                        <button className={btn2} disabled={busy !== null} onClick={() => act(item.providerId, () => send("/api/admin/leads", { action: "assess", providerId: item.providerId }), "Assessed again.")}>Assess again</button>
                        {item.state === "qualified" && !o && (
                          <button className={btn} disabled={busy !== null} onClick={() => act(item.dossierId, () => send("/api/admin/leads", { action: "draft", dossierId: item.dossierId }), "Draft created. Review it below.")}>Create draft</button>
                        )}
                      </div>
                      {o && (
                        <div className="flex flex-col gap-2 rounded-md bg-surface-2 p-3">
                          <p className="text-[13px] font-semibold text-ink-3">Message · {o.status === "planned" ? (o.approvalState === "approved" ? "approved, not sent" : "draft, waiting for you") : o.status}</p>
                          <p className="text-[14px] font-semibold">{o.subject}</p>
                          <pre className="whitespace-pre-wrap break-words font-sans text-[14px]">{o.body}</pre>
                          <div className="flex flex-wrap gap-2">
                            {o.status === "planned" && o.approvalState === "draft" && o.contentHash && (
                              <>
                                <button className={btn} disabled={busy !== null} onClick={() => act(o.id, () => send("/api/partners/admin/outreach", { action: "approve", id: o.id, contentHash: o.contentHash }), "Approved exactly this text.")}>Approve this exact text</button>
                                <button className={btn2} disabled={busy !== null} onClick={() => act(o.id, () => send("/api/partners/admin/outreach", { action: "reject", id: o.id }), "Rejected. Nothing was sent.")}>Reject</button>
                              </>
                            )}
                            {o.status === "planned" && o.approvalState === "approved" && (
                              <>
                                <button className={btn2} disabled={busy !== null} onClick={async () => { const r = await act(o.id, () => send("/api/partners/admin/outreach", { action: "dispatch", id: o.id, mode: "dry_run" }), "Preview only. Nothing was sent."); const res = r.data.result as { wouldSendTo?: string; subject?: string; body?: string } | undefined; if (res?.wouldSendTo) setBundle({ id: o.id, text: `To: ${res.wouldSendTo}\nSubject: ${res.subject}\n\n${res.body}` }); }}>Preview</button>
                                <button className={btn} disabled={busy !== null} onClick={async () => { const r = await act(o.id, () => send("/api/partners/admin/outreach", { action: "dispatch", id: o.id, mode: "export" }), "Ready to send by hand. Copy it below, send it, then press “I sent it”."); const res = r.data.result as { to?: string; subject?: string; body?: string } | undefined; if (res?.to) setBundle({ id: o.id, text: `To: ${res.to}\nSubject: ${res.subject}\n\n${res.body}` }); }}>Prepare to send by hand</button>
                                <button className={btn2} disabled={busy !== null} onClick={() => act(o.id, () => send("/api/partners/admin/outreach", { action: "confirm_sent", id: o.id }), "Recorded as sent.")}>I sent it</button>
                              </>
                            )}
                            {(o.status === "sent" || o.status === "replied") && (["replied", "agreed", "declined", "no_response"] as const).map((x) => (
                              <button key={x} className={btn2} disabled={busy !== null} onClick={() => act(o.id, () => send("/api/admin/leads", { action: "outcome", id: o.id, outcome: x, note: "" }), `Recorded: ${x.replace("_", " ")}.`)}>{x === "no_response" ? "No response" : x[0]!.toUpperCase() + x.slice(1)}</button>
                            ))}
                          </div>
                          {bundle?.id === o.id && (<><pre className="whitespace-pre-wrap break-words rounded-md bg-surface p-3 font-sans text-[13px]">{bundle.text}</pre><button className={btn2} onClick={() => void navigator.clipboard?.writeText(bundle.text)}>Copy</button></>)}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            );
            return (
              <Panel key={s.id} id={s.id} title={`${s.title} (${items.length})`} meta={s.help}>
                {s.id === "qualified" || items.length === 0 ? body : <details><summary className="min-h-11 cursor-pointer py-2 text-[14px] font-semibold text-accent-soft-ink">Show {items.length}</summary>{body}</details>}
              </Panel>
            );
          })}

          <Panel id="log" title="Outreach log" meta="Who we reached out to, what happened, and what is overdue. Last 90 days.">
            {data.log.length === 0 ? <p className="text-[14px] text-ink-3">Nothing has been drafted yet.</p> : (
              <table className="w-full text-left text-[14px]">
                <caption className="sr-only">Outreach log</caption>
                <thead><tr><th scope="col" className="py-1 pr-2">Provider</th><th scope="col" className="py-1 pr-2">Offer</th><th scope="col" className="py-1 pr-2">Status</th><th scope="col" className="py-1">Date</th></tr></thead>
                <tbody>{data.log.map((l) => <tr key={l.outreachId}><th scope="row" className="py-1 pr-2 font-normal">{l.providerName}</th><td className="py-1 pr-2">{l.utility?.replaceAll("_", " ") ?? ""}</td><td className="py-1 pr-2">{l.status}{l.followUpDue ? " · follow-up due" : ""}</td><td className="py-1">{new Date(l.sentAt ?? l.at).toLocaleDateString("en-GB")}</td></tr>)}</tbody>
              </table>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
