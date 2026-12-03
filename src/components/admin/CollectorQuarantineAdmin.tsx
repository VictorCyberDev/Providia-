"use client";

import { useEffect, useState, type FormEvent } from "react";

const REASONS = [
  "source_cycle_mismatch", "deadline_mismatch", "source_unavailable",
  "misleading_claim", "other_editorial",
] as const;
type Case = { slug: string; state: string; reason_code: string; opened_by: string; opened_at: string; opened_evidence_url: string; opened_note: string; cleared_by?: string | null };
type Event = { slug: string; action: string; actor_ref: string; at: string; note: string; evidence_url: string };
type ReadModel = { cases: Case[]; events: Event[] };

async function fetchEditorialRecords(signal?: AbortSignal): Promise<ReadModel> {
  const response = await fetch("/api/admin/collector-quarantine", { cache: "no-store", signal });
  if (!response.ok) throw new Error(response.status === 503 ? "The quarantine migration has not been commissioned or the database is unavailable." : "Could not load editorial records.");
  const next = await response.json() as ReadModel;
  return { cases: next.cases ?? [], events: next.events ?? [] };
}

export function CollectorQuarantineAdmin() {
  const [data, setData] = useState<ReadModel>({ cases: [], events: [] });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [slug, setSlug] = useState("");
  const [action, setAction] = useState<"quarantine" | "clear">("quarantine");
  const [reasonCode, setReasonCode] = useState<(typeof REASONS)[number]>("source_cycle_mismatch");
  const [evidenceUrl, setEvidenceUrl] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [refreshCount, setRefreshCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void fetchEditorialRecords(controller.signal).then((next) => {
      if (controller.signal.aborted) return;
      setData(next);
      setError("");
    }).catch((e: unknown) => {
      if (controller.signal.aborted) return;
      setError(e instanceof Error ? e.message : "Could not load editorial records.");
    });
    return () => controller.abort();
  }, [refreshCount]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/collector-quarantine", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, action, reasonCode, evidenceUrl, note }),
      });
      const body = await response.json() as { ok?: boolean; reason?: string };
      if (!response.ok || !body.ok) throw new Error(body.reason ?? "Editorial decision was refused.");
      setMessage(action === "quarantine"
        ? "Quarantine decision recorded. The listing is withheld from live discovery."
        : "Independent clearance recorded. Confirm public routing before publication.");
      setNote("");
      try {
        setData(await fetchEditorialRecords());
      } catch {
        setError("The decision was recorded, but the list could not refresh. Reload to see the latest records.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Editorial decision failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-5xl space-y-8 px-5 py-8">
      <header>
        <p className="text-[12px] font-semibold uppercase tracking-widest text-ink-3">Editorial safety · M00</p>
        <h1 className="mt-2 text-[30px] font-bold text-ink">Opportunity quarantine review</h1>
        <p className="mt-2 max-w-3xl text-[15px] leading-6 text-ink-2">
          Quarantined listings disappear from public discovery, but customers keep their saved application and statement data.
          Every action is audited. Clearance requires another editor and fresh, strict official-source verification.
        </p>
      </header>

      {error && <p role="alert" className="rounded-lg bg-warning-soft p-4 text-ink">{error}</p>}
      {message && <p role="status" className="rounded-lg bg-surface p-4 text-ink">{message}</p>}
      <section className="rounded-xl bg-surface p-5 shadow-1" aria-labelledby="decision-title">
        <h2 id="decision-title" className="text-[20px] font-semibold">Record an editorial decision</h2>
        <form onSubmit={(e) => void submit(e)} className="mt-4 grid gap-4">
          <label className="grid gap-1 text-[14px] font-medium">Exact collector slug
            <input value={slug} onChange={(e) => setSlug(e.target.value)} required maxLength={200} pattern="[a-z0-9-]+" className="rounded-md border border-line bg-bg px-3 py-2.5 text-ink" />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-[14px] font-medium">Decision
              <select value={action} onChange={(e) => setAction(e.target.value as typeof action)} className="rounded-md border border-line bg-bg px-3 py-2.5 text-ink">
                <option value="quarantine">Withhold from discovery</option>
                <option value="clear">Clear after independent verification</option>
              </select>
            </label>
            <label className="grid gap-1 text-[14px] font-medium">Reason
              <select value={reasonCode} onChange={(e) => setReasonCode(e.target.value as typeof reasonCode)} className="rounded-md border border-line bg-bg px-3 py-2.5 text-ink">
                {REASONS.map((value) => <option value={value} key={value}>{value.replaceAll("_", " ")}</option>)}
              </select>
            </label>
          </div>
          <label className="grid gap-1 text-[14px] font-medium">Official HTTPS evidence URL
            <input inputMode="url" type="url" value={evidenceUrl} onChange={(e) => setEvidenceUrl(e.target.value)} required pattern="https://.*" maxLength={2048} className="rounded-md border border-line bg-bg px-3 py-2.5 text-ink" />
          </label>
          <label className="grid gap-1 text-[14px] font-medium">Detailed editorial evidence and decision
            <textarea value={note} onChange={(e) => setNote(e.target.value)} required minLength={20} maxLength={4000} rows={4} className="rounded-md border border-line bg-bg px-3 py-2.5 text-ink" />
          </label>
          <p className="text-[13px] leading-5 text-ink-3">Clearance cannot bypass nine-fact strict verification, the second-reviewer gate or a current source-check record. No purchase or customer data is changed.</p>
          <button disabled={busy} type="submit" className="w-fit rounded-md bg-accent px-5 py-3 text-[15px] font-semibold text-accent-ink disabled:opacity-60">
            {busy ? "Recording..." : action === "quarantine" ? "Record quarantine" : "Record independent clearance"}
          </button>
        </form>
      </section>

      <section aria-labelledby="open-cases">
        <div className="mb-3 flex items-center justify-between gap-3"><h2 id="open-cases" className="text-[20px] font-semibold">Cases</h2><button type="button" disabled={busy} onClick={() => setRefreshCount((value) => value + 1)} className="text-[14px] font-semibold text-accent-soft-ink underline">Refresh</button></div>
        {data.cases.length === 0 ? <p className="text-[14px] text-ink-3">No cases returned; this does not prove that listings have been independently verified.</p> :
          <ul className="grid gap-3">
            {data.cases.map((c) => (
              <li key={c.slug} className="rounded-lg bg-surface p-4 shadow-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="break-all text-[14px]">{c.slug}</strong>
                  <span className="text-[13px] font-semibold">{c.state === "open" ? "Withheld" : "Cleared"}</span>
                </div>
                <p className="mt-2 text-[13px] text-ink-3">{c.reason_code.replaceAll("_", " ")} · {new Date(c.opened_at).toLocaleDateString("en-GB")}</p>
                <p className="mt-2 text-[14px] leading-5 text-ink-2">{c.opened_note}</p>
                <a href={c.opened_evidence_url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block break-all text-[13px] text-accent-soft-ink underline">Original source evidence</a>
                <button type="button" onClick={() => { setSlug(c.slug); setAction(c.state === "open" ? "clear" : "quarantine"); setReasonCode(c.reason_code as typeof reasonCode); setEvidenceUrl(""); setNote(""); }} className="ml-4 text-[13px] text-accent-soft-ink underline">Review case</button>
              </li>
            ))}
          </ul>}
      </section>
      <section aria-labelledby="audit-title">
        <h2 id="audit-title" className="mb-3 text-[20px] font-semibold">Immutable audit history</h2>
        <ul className="grid gap-2">{data.events.map((e, i) => (
          <li key={`${e.slug}-${e.at}-${i}`} className="rounded-lg bg-surface p-4 text-[13px] leading-5">
            <p><strong>{e.action}</strong> · {e.slug} · {new Date(e.at).toLocaleString("en-GB")}</p>
            <p className="mt-1 text-ink-3">Editor: {e.actor_ref}</p><p className="mt-1 text-ink-2">{e.note}</p>
          </li>
        ))}</ul>
      </section>
    </main>
  );
}
