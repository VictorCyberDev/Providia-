"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Panel } from "@/components/admin/Panel";
import { ago, useAdmin } from "@/lib/adminApi";
import type { AdminConsole } from "@/lib/sources/admin-console";
import { authHeader } from "@/lib/supabase/client";

/**
 * Source health and provenance console for editors. Shows the queue and the problems (sources by status and health, stale
 * verification, recent changes, unresolved fact flags, the provider correction queue, domains and ownership awaiting a decision,
 * the audit trail) and the actions that resolve them. Every action posts to /api/sources/admin/action, which checks the admin
 * allow-list, is idempotent and is audited by the database function it calls. Nothing here edits a listing fact.
 */

type Result = { ok: boolean; message: string };
const input = "min-h-10 w-full rounded-[10px] border border-line bg-surface px-3 text-[14px] text-ink outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent";
const btn = "inline-flex min-h-10 items-center justify-center rounded-[10px] bg-accent px-4 text-[14px] font-semibold text-accent-ink disabled:opacity-50";
const btnQuiet = "inline-flex min-h-10 items-center justify-center rounded-[10px] bg-surface-2 px-4 text-[14px] font-semibold text-ink disabled:opacity-50";

async function send(payload: Record<string, unknown>): Promise<Result> {
  const res = await fetch("/api/sources/admin/action", { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeader()) }, body: JSON.stringify(payload) }).catch(() => null);
  if (!res) return { ok: false, message: "Could not reach the server." };
  const json = (await res.json().catch(() => ({}))) as { ok?: boolean; outcome?: string; error?: string; problems?: Array<{ field: string; message: string }> };
  if (res.ok && json.ok) return { ok: true, message: json.outcome === "already" ? "Already in that state. Nothing changed." : "Done." };
  if (json.problems?.length) return { ok: false, message: json.problems.map((p) => `${p.field}: ${p.message}`).join("; ") };
  return { ok: false, message: `Not done (${json.error ?? res.status}).` };
}

function Form({ children, payload, submit, onDone, quiet }: { children?: ReactNode; payload: () => Record<string, unknown>; submit: string; onDone: () => void; quiet?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await send(payload());
    setResult(r);
    setBusy(false);
    if (r.ok) onDone();
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2">
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className={quiet ? btnQuiet : btn}>{busy ? "Working…" : submit}</button>
        <span role="status" aria-live="polite" className={`text-[13px] ${result && !result.ok ? "text-danger-ink" : "text-ink-3"}`}>{result?.message}</span>
      </div>
    </form>
  );
}

function Metric({ label, value, sub }: { label: string; value: string | number; sub: string }) {
  return (
    <div className="rounded-lg bg-surface p-4 shadow-1">
      <p className="text-[13px] text-ink-3">{label}</p>
      <p className="tabular mt-1 text-[26px] font-[720] tracking-[-0.02em] text-ink">{value}</p>
      <p className="mt-0.5 text-[12px] leading-4 text-ink-3">{sub}</p>
    </div>
  );
}

const Empty = ({ children }: { children: ReactNode }) => <p className="text-[14px] text-ink-3">{children}</p>;
const label = (v: string) => v.replaceAll("_", " ");
const date = (iso: string | null) => (iso ? iso.slice(0, 10) : "never");

export function SourcesConsole() {
  const { data, state, reload } = useAdmin<AdminConsole>("/api/sources/admin");

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-[28px] font-[740] tracking-[-0.03em]">Sources</h1>
        <p className="max-w-3xl text-[14px] leading-[21px] text-ink-3">Source health and provenance: what is being checked, what failed, what changed and what is waiting for an editor. Actions here are audited. Nothing on this page edits a listing or verifies a cycle.</p>
      </header>
      {state === "offline" && <p className="rounded-md bg-surface-2 px-4 py-3 text-[14px] text-ink-3">Source data appears when Providia is connected to Supabase.</p>}
      {state === "error" && <p role="alert" className="rounded-md bg-danger-soft px-4 py-3 text-[14px] text-danger-ink">The source read model could not be loaded. Nothing is shown rather than partial numbers. <button type="button" onClick={reload} className="font-semibold underline">Try again</button></p>}
      {state === "loading" && <p role="status" className="text-[14px] text-ink-3">Loading…</p>}
      {state === "ready" && data && <Console data={data} reload={reload} />}
    </div>
  );
}

function Console({ data, reload }: { data: AdminConsole; reload: () => void }) {
  const o = data.overview;
  return (
    <>
      <section aria-label="Queue and health" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric label="Queue depth" value={o.dueForRecheck} sub="active sources of live listings not checked in 24 hours" />
        <Metric label="Oldest check" value={o.oldestCheckAt ? ago(o.oldestCheckAt) : "none"} sub={o.oldestCheckAt ? `last checked ${date(o.oldestCheckAt)}` : "no active source has been checked"} />
        <Metric label="Never checked" value={o.neverChecked} sub="active sources with no check recorded" />
        <Metric label="Failed sources" value={o.byHealth.unavailable} sub={`${o.byHealth.degraded} more failing, retrying`} />
        <Metric label="Open fact flags" value={o.openFlags} sub="facts waiting for an editor" />
        <Metric label="Corrections waiting" value={o.correctionsWaiting} sub={`${o.correctionsAcceptedUnapplied} accepted, evidence not yet recorded`} />
        <Metric label="Stale verification" value={o.staleVerifiedCycles} sub="strictly verified, source last checked over 30 days ago" />
        <Metric label="Sources" value={o.sourcesTotal} sub={`${o.byStatus.active} active, ${o.byStatus.unavailable} unavailable, ${o.byStatus.redirected} redirected, ${o.byStatus.retired} retired`} />
      </section>

      <Panel id="health" title="Sources by health" meta={`Generated ${date(o.generatedAt)}`}>
        <table className="w-full text-left text-[14px]">
          <caption className="sr-only">Sources by health state</caption>
          <thead><tr className="text-[12px] uppercase tracking-[0.04em] text-ink-3"><th scope="col" className="py-1.5">State</th><th scope="col" className="py-1.5 text-right">Sources</th></tr></thead>
          <tbody>
            {Object.entries(o.byHealth).map(([k, v]) => (
              <tr key={k} className="border-t border-line"><th scope="row" className="py-1.5 font-normal capitalize text-ink-2">{k === "noHealthRow" ? "active, no health record yet" : k}</th><td className="tabular py-1.5 text-right font-semibold">{v}</td></tr>
            ))}
          </tbody>
        </table>
      </Panel>

      <Panel id="unhealthy" title="Failing and moved sources" meta="Unavailable, retrying, redirected or replaced. Most recent change first.">
        {data.unhealthySources.length === 0 ? <Empty>No failing sources.</Empty> : (
          <ul className="flex flex-col gap-2">
            {data.unhealthySources.map((s) => (
              <li key={s.sourceId} className="rounded-md bg-surface-2 px-3 py-2 text-[14px]">
                <p className="break-all font-semibold">{s.url ?? `source ${s.sourceId}`}</p>
                <p className="text-ink-3">{label(s.state)} · {s.consecutiveFailures} failures in a row · last success {date(s.lastSuccessAt)} · HTTP {s.lastHttpStatus ?? "none"} · since {date(s.stateChangedAt)}{s.cycleId ? ` · ${s.cycleId}` : ""}</p>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel id="stale" title="Stale verification" meta="Listings an editor verified whose sources have not been checked for over 30 days (or ever). A prompt to re-verify.">
        {data.staleVerification.length === 0 ? <Empty>None.</Empty> : (
          <ul className="flex flex-col gap-1.5 text-[14px]">
            {data.staleVerification.map((c) => <li key={c.cycleId}><span className="font-semibold">{c.title}</span> <span className="text-ink-3">· {c.daysSinceCheck == null ? "never checked" : `${c.daysSinceCheck} days since the last check`} · {c.cycleId}</span></li>)}
          </ul>
        )}
      </Panel>

      <Panel id="changes" title="Recent change events" meta="Fact changes and source events, newest first.">
        {data.recentChanges.length === 0 ? <Empty>No change events recorded.</Empty> : (
          <ul className="flex flex-col gap-1.5 text-[14px]">
            {data.recentChanges.map((c) => (
              <li key={c.entryId}><span className="font-semibold">{label(c.detailType ?? c.entryType)}</span> <span className="text-ink-3">· {c.factKey ? `${label(c.factKey)} · ` : ""}{c.materiality ?? "n/a"} · {date(c.occurredAt)} · {c.cycleId ?? "no listing"}</span></li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel id="flags" title="Unresolved fact flags" meta="One fact under review each. Clearing a flag says an editor reviewed that fact; it changes no fact and no verification.">
        {data.flags.length === 0 ? <Empty>No open flags.</Empty> : (
          <ul className="flex flex-col gap-4">
            {data.flags.map((f) => (
              <li key={f.id} className="flex flex-col gap-2 rounded-md bg-surface-2 p-3 text-[14px]">
                <p><span className="font-semibold">{label(f.factKey)}</span> on {f.cycleId} <span className="text-ink-3">· raised {date(f.raisedAt)}</span></p>
                <p className="text-ink-2">{f.reason}</p>
                <FlagForm id={f.id} onDone={reload} />
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel id="corrections" title="Provider corrections" meta="submitted → under review → accepted or rejected → applied as reviewed evidence. A claim is never applied automatically.">
        {data.corrections.length === 0 ? <Empty>No corrections waiting.</Empty> : (
          <ul className="flex flex-col gap-4">
            {data.corrections.map((c) => <CorrectionItem key={c.id} c={c} onDone={reload} />)}
          </ul>
        )}
      </Panel>

      <Panel id="domains" title="Provider domains awaiting a decision" meta="Verification is an editorial decision with a stated basis. Only confirmed domains are shown on provider pages.">
        {data.domains.length === 0 ? <Empty>No unverified domains.</Empty> : (
          <ul className="flex flex-col gap-4">
            {data.domains.map((d) => (
              <li key={d.id} className="flex flex-col gap-2 rounded-md bg-surface-2 p-3 text-[14px]">
                <p><span className="font-semibold">{d.domain}</span> <span className="text-ink-3">· {d.providerId} · {d.kind}</span></p>
                <DomainForm id={d.id} onDone={reload} />
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel id="ownership" title="Official sources without an owner" meta="Owner needs the source host to sit under a verified domain of the provider; otherwise choose another relation.">
        {data.unownedSources.length === 0 ? <Empty>Every official source has an ownership record.</Empty> : (
          <ul className="flex flex-col gap-4">
            {data.unownedSources.map((s) => (
              <li key={s.sourceId} className="flex flex-col gap-2 rounded-md bg-surface-2 p-3 text-[14px]">
                <p className="break-all"><span className="font-semibold">{s.url}</span> <span className="text-ink-3">· tier {s.tier} · {s.cycleId ?? "no listing"}</span></p>
                <OwnershipForm sourceId={s.sourceId} providerId={s.providerId} onDone={reload} />
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel id="audit" title="Audit trail" meta="The latest editorial actions in this module. Append-only.">
        {data.audit.length === 0 ? <Empty>No actions recorded yet.</Empty> : (
          <ul className="flex flex-col gap-1 text-[13px] text-ink-2">
            {data.audit.map((a) => <li key={a.id}>{date(a.createdAt)} · {a.actorRef} · {a.subjectType} {a.subjectId} · {a.action}</li>)}
          </ul>
        )}
      </Panel>
    </>
  );
}

function FlagForm({ id, onDone }: { id: number; onDone: () => void }) {
  const [note, setNote] = useState("");
  return (
    <Form payload={() => ({ action: "clear_flag", flagId: id, note })} submit="Clear flag" onDone={onDone}>
      <label className="text-[13px] font-semibold" htmlFor={`flag-note-${id}`}>Note (required)</label>
      <input id={`flag-note-${id}`} className={input} value={note} onChange={(e) => setNote(e.target.value)} required minLength={3} maxLength={1000} placeholder="What was reviewed and what was found" />
    </Form>
  );
}

function DomainForm({ id, onDone }: { id: number; onDone: () => void }) {
  const [state, setState] = useState<"verified" | "rejected">("verified");
  const [basis, setBasis] = useState("");
  return (
    <Form payload={() => ({ action: "set_domain_verification", domainId: id, state, basis })} submit="Save decision" onDone={onDone}>
      <label className="text-[13px] font-semibold" htmlFor={`dom-state-${id}`}>Decision</label>
      <select id={`dom-state-${id}`} className={input} value={state} onChange={(e) => setState(e.target.value as "verified" | "rejected")}>
        <option value="verified">Confirm this domain belongs to the provider</option>
        <option value="rejected">Reject: it does not</option>
      </select>
      <label className="text-[13px] font-semibold" htmlFor={`dom-basis-${id}`}>Basis (required)</label>
      <input id={`dom-basis-${id}`} className={input} value={basis} onChange={(e) => setBasis(e.target.value)} required minLength={5} maxLength={1000} placeholder="How you know, for example the link from the provider's official channel" />
    </Form>
  );
}

function OwnershipForm({ sourceId, providerId, onDone }: { sourceId: number; providerId: string | null; onDone: () => void }) {
  const [provider, setProvider] = useState(providerId ?? "");
  const [relation, setRelation] = useState<"owner" | "delegated" | "aggregator" | "third_party">("owner");
  const [basis, setBasis] = useState("");
  return (
    <Form payload={() => ({ action: "set_ownership", sourceId, providerId: provider, relation, basis })} submit="Set ownership" onDone={onDone}>
      <label className="text-[13px] font-semibold" htmlFor={`own-provider-${sourceId}`}>Provider id</label>
      <input id={`own-provider-${sourceId}`} className={input} value={provider} onChange={(e) => setProvider(e.target.value)} required pattern="provider:[a-z0-9:-]+" placeholder="provider:example" />
      <label className="text-[13px] font-semibold" htmlFor={`own-rel-${sourceId}`}>Relation</label>
      <select id={`own-rel-${sourceId}`} className={input} value={relation} onChange={(e) => setRelation(e.target.value as typeof relation)}>
        <option value="owner">Owner (needs a verified domain)</option>
        <option value="delegated">Delegated</option>
        <option value="aggregator">Aggregator</option>
        <option value="third_party">Third party</option>
      </select>
      <label className="text-[13px] font-semibold" htmlFor={`own-basis-${sourceId}`}>Basis (required)</label>
      <input id={`own-basis-${sourceId}`} className={input} value={basis} onChange={(e) => setBasis(e.target.value)} required minLength={3} maxLength={1000} />
    </Form>
  );
}

function CorrectionItem({ c, onDone }: { c: AdminConsole["corrections"][number]; onDone: () => void }) {
  const [note, setNote] = useState("");
  const [sourceId, setSourceId] = useState(c.evidenceSources[0]?.id ? String(c.evidenceSources[0].id) : "");
  const claimed = typeof c.claimed === "string" ? c.claimed : JSON.stringify(c.claimed);
  return (
    <li className="flex flex-col gap-2 rounded-md bg-surface-2 p-3 text-[14px]">
      <p><span className="font-semibold">{label(c.factKey)}</span> on {c.cycleId ?? "no listing"} <span className="text-ink-3">· {c.providerId} · {label(c.state)}{c.applied ? " · applied" : ""} · {date(c.createdAt)}</span></p>
      <p>Claims: <span className="font-semibold">{claimed}</span></p>
      {c.evidenceUrl && <p className="break-all text-ink-2">Evidence offered: <a href={c.evidenceUrl} rel="noopener noreferrer nofollow" className="underline">{c.evidenceUrl}</a> (not fetched by Providia)</p>}
      {c.note && <p className="text-ink-2">Their note: {c.note}</p>}
      {c.decisionNote && <p className="text-ink-2">Decision note ({c.decidedBy}): {c.decisionNote}</p>}

      {(c.state === "submitted" || c.state === "under_review") && (
        <div className="flex flex-col gap-2">
          <label className="text-[13px] font-semibold" htmlFor={`corr-note-${c.id}`}>Note (required to accept or reject)</label>
          <input id={`corr-note-${c.id}`} className={input} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
          <div className="flex flex-wrap gap-2">
            {c.state === "submitted" && <Form payload={() => ({ action: "review_correction", correctionId: c.id, to: "under_review", note })} submit="Start review" onDone={onDone} quiet />}
            {c.state === "under_review" && <Form payload={() => ({ action: "review_correction", correctionId: c.id, to: "accepted", note })} submit="Accept (opens a review flag)" onDone={onDone} />}
            <Form payload={() => ({ action: "review_correction", correctionId: c.id, to: "rejected", note })} submit="Reject" onDone={onDone} quiet />
          </div>
        </div>
      )}

      {c.state === "accepted" && !c.applied && c.cycleId && (
        <div className="flex flex-col gap-2">
          <p className="text-ink-2">Accepted. Record it as reviewed evidence from an official source of this listing. This does not edit the listing or verify it.</p>
          {c.evidenceSources.length === 0 ? <p className="text-ink-3">This listing has no official source recorded yet, so evidence cannot be recorded.</p> : (
            <Form payload={() => ({ action: "apply_correction", correctionId: c.id, sourceId: Number(sourceId), note })} submit="Record evidence" onDone={onDone}>
              <label className="text-[13px] font-semibold" htmlFor={`corr-src-${c.id}`}>Official source</label>
              <select id={`corr-src-${c.id}`} className={input} value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
                {c.evidenceSources.map((s) => <option key={s.id} value={s.id}>{s.url} (tier {s.tier})</option>)}
              </select>
              <label className="text-[13px] font-semibold" htmlFor={`corr-ev-note-${c.id}`}>Note (required)</label>
              <input id={`corr-ev-note-${c.id}`} className={input} value={note} onChange={(e) => setNote(e.target.value)} required minLength={3} maxLength={1000} placeholder="Where on the official page this is stated" />
            </Form>
          )}
        </div>
      )}
    </li>
  );
}
