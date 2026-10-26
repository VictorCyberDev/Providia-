"use client";
import { useState, type FormEvent } from "react";
import { CORRECTION_FACTS, CORRECTION_FACT_LABEL, LIMITS } from "@/lib/sources/correction-facts";

/**
 * "Report a correction" on a provider page. A plain HTML form that posts to /api/sources/corrections and works without
 * JavaScript; with JavaScript it posts JSON and reports the result in place. It only ever creates a claim for an editor to
 * review: nothing on the site changes until an editor has checked it against the official page.
 */

type Status = { kind: "idle" } | { kind: "sending" } | { kind: "ok"; duplicate: boolean } | { kind: "error"; message: string; problems: string[] };

const field = "min-h-11 w-full rounded-[12px] border border-line bg-surface px-3.5 text-[16px] text-ink outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent";
const label = "text-[15px] font-semibold text-ink";
const hint = "text-[14px] leading-[20px] text-ink-3";

export function CorrectionForm({ providerSlug, providerName, cycles }: { providerSlug: string; providerName: string; cycles: Array<{ id: string; title: string }> }) {
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const body: Record<string, string> = { provider: providerSlug };
    for (const k of ["cycle", "fact", "claimed", "evidenceUrl", "note", "website"]) {
      const v = fd.get(k);
      if (typeof v === "string" && v.trim() !== "") body[k] = v;
    }
    setStatus({ kind: "sending" });
    try {
      const res = await fetch("/api/sources/corrections", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; duplicate?: boolean; error?: string; problems?: Array<{ field: string; message: string }> };
      if (res.ok && json.ok) {
        setStatus({ kind: "ok", duplicate: json.duplicate === true });
        form.reset();
      } else if (res.status === 429) setStatus({ kind: "error", message: "Too many corrections were sent from here. Try again in a while.", problems: [] });
      else if (res.status === 400) setStatus({ kind: "error", message: "Please check the form.", problems: (json.problems ?? []).map((p) => `${p.field}: ${p.message}`) });
      else setStatus({ kind: "error", message: "We could not record that right now. Please try again later.", problems: [] });
    } catch {
      setStatus({ kind: "error", message: "We could not reach the server. Check your connection and try again.", problems: [] });
    }
  }

  return (
    <form method="post" action="/api/sources/corrections" onSubmit={onSubmit} className="flex max-w-2xl flex-col gap-4 rounded-lg bg-surface p-5 shadow-1" aria-describedby="correction-note">
      <input type="hidden" name="provider" value={providerSlug} />
      <p id="correction-note" className="text-[15px] leading-[22px] text-ink-2">
        Something about {providerName} wrong or out of date? Tell us. An editor will check it against the official page. Nothing changes on the site until they have, and sending this does not mean we agree.
      </p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="correction-fact" className={label}>What is wrong?</label>
        <select id="correction-fact" name="fact" required defaultValue="" className={field}>
          <option value="" disabled>Choose one</option>
          {CORRECTION_FACTS.map((f) => (
            <option key={f} value={f}>{CORRECTION_FACT_LABEL[f]}</option>
          ))}
        </select>
      </div>
      {cycles.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="correction-cycle" className={label}>Which listing? (optional)</label>
          <select id="correction-cycle" name="cycle" defaultValue="" className={field}>
            <option value="">Not about one listing</option>
            {cycles.map((c) => (
              <option key={c.id} value={c.id}>{c.title}</option>
            ))}
          </select>
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="correction-claimed" className={label}>What should it say?</label>
        <input id="correction-claimed" name="claimed" required maxLength={LIMITS.claimedMax} autoComplete="off" className={field} aria-describedby="correction-claimed-hint" />
        <p id="correction-claimed-hint" className={hint}>Dates: write YYYY-MM-DD. Open or closed: write open or closed. Links: start with https://</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="correction-evidence" className={label}>Link to the official page that shows it (optional)</label>
        <input id="correction-evidence" name="evidenceUrl" type="url" inputMode="url" maxLength={LIMITS.urlMax} autoComplete="off" placeholder="https://" className={field} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="correction-note-text" className={label}>Anything else we should know? (optional)</label>
        <textarea id="correction-note-text" name="note" rows={3} maxLength={LIMITS.noteMax} className={`${field} py-2.5`} />
        <p className={hint}>Please do not include passwords, bank details or other private information.</p>
      </div>
      {/* Honeypot: hidden from people and assistive technology. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="correction-website">Leave this empty</label>
        <input id="correction-website" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="flex items-center gap-4">
        <button type="submit" disabled={status.kind === "sending"} className="inline-flex min-h-12 items-center justify-center rounded-[14px] bg-accent px-6 text-[16px] font-semibold text-accent-ink disabled:opacity-60">
          {status.kind === "sending" ? "Sending…" : "Send correction"}
        </button>
      </div>
      <div role="status" aria-live="polite" className="text-[15px] leading-[22px]">
        {status.kind === "ok" && <p className="font-semibold text-ink">{status.duplicate ? "We already have this correction waiting for an editor." : "Thank you. We have received your correction and an editor will look at it."}</p>}
        {status.kind === "error" && (
          <div className="text-danger-ink">
            <p className="font-semibold">{status.message}</p>
            {status.problems.length > 0 && (
              <ul className="list-disc pl-5">
                {status.problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </form>
  );
}
