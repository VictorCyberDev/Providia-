"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { countryName } from "@/data";
import { adminPost, useAdmin } from "@/lib/adminApi";
import { LoadState, PageHead, Table, when } from "./parts";
import { Panel } from "./Panel";

const Wrap = ({ children }: { children: React.ReactNode }) => <Suspense>{children}</Suspense>;
const ok = (res: boolean, msg: string) => toast(res ? msg : "That didn’t work. Try again.", res ? undefined : { tone: "error" });

/* ---------------------------------------------------------------- Action queue */
export function ActionsAdmin() {
  const { data, state, reload } = useAdmin<{ items: Array<{ id: string; kind: string; title: string; why: string | null; severity: string; deep_link: string | null; created_at: string }> }>("/api/admin/actions");
  const act = async (id: string, op: string, days?: number) => {
    ok(await adminPost("/api/admin/actions", { id, op, days }), op === "snooze" ? "Snoozed." : "Done.");
    reload();
  };
  return (
    <div className="flex flex-col gap-6">
      <PageHead title="Action queue" sub="Decisions waiting for you. Each links to the records behind it." />
      <LoadState state={state} />
      {data && (
        <Panel title={`${data.items.length} open`}>
          {data.items.length === 0 ? (
            <p className="text-[14px] text-ink-3">Nothing needs a decision right now.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {data.items.map((a) => (
                <li key={a.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">
                      {a.deep_link ? <Link className="underline-offset-2 hover:underline" href={a.deep_link}>{a.title}</Link> : a.title}
                      {a.severity === "high" && <Badge tone="warning">High</Badge>}
                    </p>
                    {a.why && <p className="text-[13px] text-ink-3">{a.why}</p>}
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => void act(a.id, "done")}>Done</Button>
                    <Button size="sm" variant="quiet" onClick={() => void act(a.id, "snooze", 3)}>Snooze 3d</Button>
                    <Button size="sm" variant="quiet" onClick={() => void act(a.id, "dismiss")}>Dismiss</Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Prospects */
const STAGE_CHIPS = ["ready_for_review", "discovered", "researching", "approved_to_contact", "sent", "replied", "qualified", "partner", "snoozed", "lost", "suppressed"];
function ProspectsInner() {
  const params = useSearchParams();
  const router = useRouter();
  const qs = ["stage", "type", "country", "q", "page"].flatMap((k) => (params.get(k) ? [`${k}=${encodeURIComponent(params.get(k) as string)}`] : [])).join("&");
  const { data, state } = useAdmin<{ items: Array<{ id: string; prospect_type: string; name: string; organization: string | null; country: string | null; stage: string; confidence: number; next_action: string | null; contact_public: string | null; updated_at: string }>; total: number; page: number; perPage: number; byStage: Record<string, number> }>(`/api/admin/prospects${qs ? `?${qs}` : ""}`);
  const go = (stage: string | null) => router.push(stage ? `/admin/growth/prospects?stage=${stage}` : "/admin/growth/prospects");
  return (
    <div className="flex flex-col gap-6">
      <PageHead title="Prospects" sub="Partnership leads found by the growth worker or added by you. Every one opens into a full dossier." />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by stage">
        <button type="button" aria-pressed={!params.get("stage")} onClick={() => go(null)} className={`rounded-full px-3 py-1.5 text-[13px] font-semibold ${!params.get("stage") ? "bg-ink text-surface" : "bg-surface-2 text-ink-2"}`}>All</button>
        {STAGE_CHIPS.map((s) => (
          <button key={s} type="button" aria-pressed={params.get("stage") === s} onClick={() => go(s)} className={`rounded-full px-3 py-1.5 text-[13px] font-semibold ${params.get("stage") === s ? "bg-ink text-surface" : "bg-surface-2 text-ink-2"}`}>
            {s.replace(/_/g, " ")}{data?.byStage[s] ? ` · ${data.byStage[s]}` : ""}
          </button>
        ))}
      </div>
      <LoadState state={state} />
      {data && (
        <Table title={`${data.total} prospect${data.total === 1 ? "" : "s"}`} rowKey={(r) => r.id} empty="No prospects in this view. Run the growth worker from Jobs to find some." rows={data.items}
          cols={[
            { label: "Name", cell: (r) => <Link className="font-semibold underline-offset-2 hover:underline" href={`/admin/growth/prospects/${r.id}`}>{r.name}</Link> },
            { label: "Type", cell: (r) => r.prospect_type.replace(/_/g, " ") },
            { label: "Country", cell: (r) => (r.country ? countryName(r.country) : "Unknown") },
            { label: "Stage", cell: (r) => <Badge>{r.stage.replace(/_/g, " ")}</Badge> },
            { label: "Confidence", cell: (r) => `${Math.round(r.confidence * 100)}%` },
            { label: "Public contact", cell: (r) => (r.contact_public ? "yes" : "no") },
            { label: "Updated", cell: (r) => when(r.updated_at) },
          ]} />
      )}
    </div>
  );
}
export const ProspectsAdmin = () => <Wrap><ProspectsInner /></Wrap>;

interface ProspectFull { prospect: Record<string, unknown> & { id: string; name: string; stage: string; source_urls: string[]; draft_subject: string | null; draft_body: string | null; contact_public: string | null; contact_route: string | null; suppressed: boolean }; events: Array<{ at: string; actor: string; kind: string; body: string | null }>; sendEnabled: boolean }
export function ProspectDetail({ id }: { id: string }) {
  const { data, state, reload } = useAdmin<ProspectFull>(`/api/admin/prospects/${id}`);
  const [note, setNote] = useState("");
  const [subject, setSubject] = useState<string | null>(null);
  const [body, setBody] = useState<string | null>(null);
  const [exported, setExported] = useState<string | null>(null);
  const post = async (payload: Record<string, unknown>, msg: string) => {
    const res = await fetch(`/api/admin/prospects/${id}`, { method: "POST", headers: { "Content-Type": "application/json", ...(await import("@/lib/supabase/client").then((m) => m.authHeader())) }, body: JSON.stringify(payload) }).catch(() => null);
    const j = (await res?.json().catch(() => null)) as { ok?: boolean; mode?: string; to?: string; subject?: string; body?: string; note?: string; reason?: string } | null;
    if (j?.mode === "export") setExported(`To: ${j.to}\nSubject: ${j.subject}\n\n${j.body}\n\n(${j.note})`);
    ok(Boolean(res?.ok), j?.mode === "export" ? "Live sending is off: the message is shown below for you to send by hand." : msg);
    if (!res?.ok && j?.reason) toast(`Not allowed: ${j.reason.replace(/-/g, " ")}`, { tone: "error" });
    reload();
  };
  const p = data?.prospect;
  const hasPublicEmail = typeof p?.contact_public === "string" && /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(p.contact_public);
  const canPrepareSend = Boolean(p && p.stage === "approved_to_contact" && !p.suppressed && hasPublicEmail && p.draft_subject && p.draft_body);
  return (
    <div className="flex flex-col gap-6">
      <Link href="/admin/growth/prospects" className="text-[14px] text-ink-3 hover:text-ink">← Prospects</Link>
      <LoadState state={state} />
      {p && data && (
        <>
          <PageHead title={p.name} sub={`${String(p.prospect_type).replace(/_/g, " ")} · ${p.country ? countryName(String(p.country)) : "Country unknown"} · stage ${p.stage.replace(/_/g, " ")}${p.suppressed ? " · SUPPRESSED" : ""}`} />
          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Dossier" meta={`Confidence ${Math.round(Number(p.confidence) * 100)}%`}>
              <dl className="flex flex-col gap-2 text-[14px]">
                {([["Organization", p.organization], ["Role", p.role], ["Institution", p.institution], ["Audience", p.audience], ["Evidence", p.evidence], ["Why Providia fits", p.why_fit], ["Proposed offer", p.proposed_offer], ["Acquisition potential", p.acquisition_potential], ["Commercial potential", p.commercial_potential], ["Still to research", p.missing_research], ["Recommended next action", p.next_action], ["Public contact", p.contact_public], ["Contact route", p.contact_route], ["Contact source", p.contact_source]] as Array<[string, unknown]>).map(([k, v]) => (
                  <div key={k}><dt className="text-ink-3">{k}</dt><dd className="font-medium">{v ? String(v) : "—"}</dd></div>
                ))}
                <div><dt className="text-ink-3">Sources</dt><dd>{p.source_urls.map((u) => <a key={u} className="block break-all underline" href={u} target="_blank" rel="noopener noreferrer">{u}</a>)}</dd></div>
              </dl>
            </Panel>
            <Panel title="Draft outreach" meta="Nothing is sent until you approve it here.">
              {p.stage === "approved_to_contact" && !hasPublicEmail && (
                <p role="alert" className="mb-3 rounded-md border border-line bg-surface-2 p-3 text-[13px] text-ink-2">Direct email is blocked: this approved prospect has no usable public email address. Select Research more to verify a legitimate contact route. Approval alone does not enable sending.</p>
              )}
              {p.stage === "approved_to_contact" && hasPublicEmail && !data.sendEnabled && (
                <p role="status" className="mb-3 rounded-md border border-line bg-surface-2 p-3 text-[13px] text-ink-2">Live sending is disabled by production configuration. Preparing the email below will not send it or record it as sent.</p>
              )}
              <TextField label="Subject" value={subject ?? p.draft_subject ?? ""} onChange={(e) => setSubject(e.target.value)} />
              <label className="mt-3 block text-[14px] font-medium">Message<textarea className="mt-1 min-h-40 w-full rounded-md border border-line bg-surface p-3 text-[14px]" value={body ?? p.draft_body ?? ""} onChange={(e) => setBody(e.target.value)} /></label>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => void post({ op: "edit_draft", subject: subject ?? p.draft_subject, body: body ?? p.draft_body }, "Draft saved.")}>Save edit</Button>
                <Button size="sm" onClick={() => void post({ op: "approve" }, "Approved to contact.")} disabled={p.stage === "approved_to_contact"}>Approve</Button>
                <Button size="sm" variant="secondary" onClick={() => void post({ op: "send" }, "Sent.")} disabled={!canPrepareSend}>{data.sendEnabled ? "Send email" : "Prepare email for manual send"}</Button>
                {p.stage === "approved_to_contact" && <Button size="sm" variant="quiet" onClick={() => void post({ op: "confirm_manual_send" }, "Marked as sent by hand.")}>I sent it by hand</Button>}
              </div>
              {exported && <pre className="mt-3 whitespace-pre-wrap rounded-md bg-surface-2 p-3 text-[13px]">{exported}</pre>}
              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" variant="quiet" onClick={() => void post({ op: "research_more" }, "Marked for more research.")}>Research more</Button>
                <Button size="sm" variant="quiet" onClick={() => void post({ op: "snooze", days: 7 }, "Snoozed 7 days.")}>Snooze 7d</Button>
                <Button size="sm" variant="quiet" onClick={() => void post({ op: "reject" }, "Rejected.")}>Reject</Button>
                <Button size="sm" variant="quiet" onClick={() => void post({ op: "suppress" }, "Suppressed.")}>Suppress</Button>
              </div>
              <div className="mt-4 flex gap-2">
                <div className="min-w-0 flex-1"><TextField label="Add a note" value={note} onChange={(e) => setNote(e.target.value)} /></div>
                <Button size="sm" variant="secondary" onClick={() => { void post({ op: "note", note }, "Note added."); setNote(""); }} disabled={!note.trim()}>Add</Button>
              </div>
            </Panel>
            <Table title="History" rowKey={(r) => r.at + r.kind + (r.body ?? "")} rows={data.events} cols={[{ label: "When", cell: (e) => when(e.at) }, { label: "Who", cell: (e) => e.actor }, { label: "What", cell: (e) => `${e.kind}: ${e.body ?? ""}` }]} />
          </div>
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Markets */
export function MarketsAdmin() {
  const { data, state } = useAdmin<{ markets: Array<{ country: string; users: number; new7: number; prev7: number; activated: number; payers: number; score: number | null; recommendations: Array<{ rec: string; because: string }> }>; signalCounts: Record<string, number>; total: number }>("/api/admin/markets");
  return (
    <div className="flex flex-col gap-6">
      <PageHead title="Markets" sub="One row per declared country. Users who never gave a country are shown as Unknown and are not scored." />
      <LoadState state={state} />
      {data && (
        <>
          <Table title="Countries" rowKey={(m) => m.country} rows={data.markets} cols={[
            { label: "Country", cell: (m) => <Link className="font-semibold underline-offset-2 hover:underline" href={`/admin/growth/markets/${m.country}`}>{m.country === "unknown" ? "Unknown" : countryName(m.country)}</Link> },
            { label: "Users", cell: (m) => m.users }, { label: "New 7d", cell: (m) => `${m.new7} (prev ${m.prev7})` }, { label: "Activated", cell: (m) => m.activated }, { label: "Payers", cell: (m) => m.payers },
            { label: "Score", cell: (m) => m.score ?? "n/a" },
            { label: "Recommendation", cell: (m) => m.recommendations.map((r) => r.rec.replace(/_/g, " ").toLowerCase()).join(", ") },
          ]} />
          <Table title="Approximate signup country (a signal, not declared)" meta="From the request edge when the account claimed its first visit. Kept separate from the country a user states." rowKey={(r) => r[0]} rows={Object.entries(data.signalCounts)} empty="No signup signal recorded yet." cols={[{ label: "Country", cell: (r) => countryName(r[0]) }, { label: "Signups", cell: (r) => r[1] }]} />
        </>
      )}
    </div>
  );
}

export function MarketRoom({ country }: { country: string }) {
  const [engaged, setEngaged] = useState(false);
  const { data, state } = useAdmin<{ country: string; facts: { users: number; new7: number; prev7: number; activated: number; returned: number; payers: number; creators: number; leads: number } | null; score: { score: number | null; recommendations: Array<{ rec: string; because: string }> } | null; users: Array<{ id: string; createdAt: string; activated: boolean; returned: boolean; payer: boolean }>; memberCount: number; leads: Array<{ id: string; name: string; prospect_type: string; stage: string }>; organizations: Array<{ id: string; name: string }>; ambassadorsTotal: number; note: string }>(`/api/admin/markets/${country}${engaged ? "?engaged=1" : ""}`);
  const f = data?.facts;
  return (
    <div className="flex flex-col gap-6">
      <Link href="/admin/growth/markets" className="text-[14px] text-ink-3 hover:text-ink">← Markets</Link>
      <PageHead title={country === "unknown" ? "Unknown country" : countryName(country.toUpperCase())} sub="Everything Providia knows about this market, with the people behind each number." />
      <LoadState state={state} />
      {data && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Numbers">
            {f ? (
              <dl className="grid grid-cols-2 gap-3 text-[14px]">
                {([["Users", f.users], ["New 7 days", `${f.new7} (prev ${f.prev7})`], ["Activated", f.activated], ["Returned", f.returned], ["Real active payers", f.payers], ["Creators", f.creators], ["Prospects", f.leads], ["Score", data.score?.score ?? "n/a"]] as Array<[string, string | number]>).map(([k, v]) => (<div key={k}><dt className="text-ink-3">{k}</dt><dd className="text-[20px] font-bold">{v}</dd></div>))}
              </dl>
            ) : <p className="text-[14px] text-ink-3">No users recorded for this market.</p>}
          </Panel>
          <Panel title="Recommendations" meta="Rules over the numbers on this page.">
            <ul className="flex flex-col gap-2 text-[14px]">{(data.score?.recommendations ?? []).map((r) => (<li key={r.rec}><strong>{r.rec.replace(/_/g, " ").toLowerCase()}</strong>: {r.because}</li>))}</ul>
            <p className="mt-3 text-[12px] text-ink-3">{data.note}</p>
          </Panel>
          <Panel title={`${data.memberCount} ${engaged ? "activated " : ""}users`} action={<Button size="sm" variant="secondary" onClick={() => setEngaged((e) => !e)}>{engaged ? "Show everyone" : "Only activated"}</Button>} className="lg:col-span-2">
            <ul className="flex flex-col divide-y divide-line text-[14px]">
              {data.users.map((u) => (<li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><Link className="underline-offset-2 hover:underline" href={`/admin/users/${u.id}`}>Open person · joined {when(u.createdAt)}</Link><span className="flex gap-1.5">{u.activated && <Badge>activated</Badge>}{u.returned && <Badge>returned</Badge>}{u.payer && <Badge tone="accent">paid</Badge>}</span></li>))}
            </ul>
          </Panel>
          <Table title="Prospects here" rowKey={(l) => l.id} rows={data.leads} empty="No prospects in this country." cols={[{ label: "Name", cell: (l) => <Link className="underline" href={`/admin/growth/prospects/${l.id}`}>{l.name}</Link> }, { label: "Type", cell: (l) => l.prospect_type.replace(/_/g, " ") }, { label: "Stage", cell: (l) => l.stage.replace(/_/g, " ") }]} />
          <Table title="Sponsor organizations" rowKey={(o) => o.id} rows={data.organizations} empty="None yet." cols={[{ label: "Name", cell: (o) => o.name }]} />
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Jobs */
export function JobsAdmin() {
  const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const status = params?.get("status");
  const { data, state, reload } = useAdmin<{ jobs: Array<{ job: string; lastRunAt: string | null; lastStatus: string | null; lastSuccessAt: string | null; durationMs: number | null; created: number; errors: number; summary: string | null }>; runs: Array<{ id: number; job: string; trigger: string; status: string; started_at: string; processed: number; created: number; skipped: number; errors: number; summary: string | null; detail: Record<string, unknown> | null }>; schedule: Array<{ job: string; cron: string; note: string }>; llmConfigured: boolean; discoveryProvider: string }>(`/api/admin/jobs${status ? `?status=${encodeURIComponent(status)}` : ""}`);
  const [running, setRunning] = useState(false);
  const run = async () => {
    setRunning(true);
    const res = await fetch("/api/admin/jobs", { method: "POST", headers: { "Content-Type": "application/json", ...(await import("@/lib/supabase/client").then((m) => m.authHeader())) }, body: JSON.stringify({ job: "growth_intelligence" }) }).catch(() => null);
    const j = (await res?.json().catch(() => null)) as { ok?: boolean; error?: string; stats?: { summary?: string } } | null;
    setRunning(false);
    toast(j?.ok ? `Run finished: ${j.stats?.summary ?? "done"}` : `Run failed: ${j?.error ?? "unknown"}`, j?.ok ? undefined : { tone: "error" });
    reload();
  };
  return (
    <div className="flex flex-col gap-6">
      <PageHead title="Jobs" sub="Whether the business-critical jobs actually run: last run, last success, duration and results." />
      <LoadState state={state} />
      {data && (
        <>
          <Panel title="Growth intelligence" meta={`Schedule: ${data.schedule[0]?.cron} (${data.schedule[0]?.note}). Discovery: ${data.discoveryProvider}. Reasoning: ${data.llmConfigured ? "Groq (model key configured)" : "none: no model key"}.`} action={<Button size="sm" loading={running} onClick={() => void run()}>Run now (bounded)</Button>}>
            <p className="text-[13px] text-ink-3">A manual run uses small limits and never sends anything. Prospects appear in Prospects and the Action queue.</p>
          </Panel>
          <Table title="Jobs" rowKey={(j) => j.job} rows={data.jobs} empty="No job has run yet." cols={[{ label: "Job", cell: (j) => j.job }, { label: "Last run", cell: (j) => when(j.lastRunAt) }, { label: "Status", cell: (j) => <Badge tone={j.lastStatus === "failed" ? "warning" : undefined}>{j.lastStatus ?? "never"}</Badge> }, { label: "Last success", cell: (j) => when(j.lastSuccessAt) }, { label: "Duration", cell: (j) => (j.durationMs === null ? "—" : `${Math.round(j.durationMs / 1000)}s`) }, { label: "Created", cell: (j) => j.created }, { label: "Errors", cell: (j) => j.errors }, { label: "Summary", cell: (j) => j.summary ?? "" }]} />
          <Table title="Recent runs" rowKey={(r) => String(r.id)} rows={data.runs} cols={[{ label: "When", cell: (r) => when(r.started_at) }, { label: "Job", cell: (r) => r.job }, { label: "Trigger", cell: (r) => r.trigger }, { label: "Status", cell: (r) => r.status }, { label: "Processed / created / skipped / errors", cell: (r) => `${r.processed} / ${r.created} / ${r.skipped} / ${r.errors}` }, { label: "Provider · model · candidates → pages → grounded · seconds", cell: (r) => { const d = r.detail ?? {}; return d.discoveryProvider ? `${String(d.discoveryProvider)} · ${String(d.reasoningProvider)}/${String(d.model)} · ${String(d.candidates ?? 0)} → ${String(d.pagesFetched ?? 0)} → ${String(d.grounded ?? 0)} · ${Math.round(Number(d.durationMs ?? 0) / 1000)}s` : ""; } }]} />
        </>
      )}
    </div>
  );
}
