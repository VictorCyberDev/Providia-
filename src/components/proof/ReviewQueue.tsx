"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Skeleton, StateView } from "@/components/ui/States";
import { TextArea, TextField } from "@/components/ui/Field";
import { useAdmin } from "@/lib/adminApi";
import { authHeader } from "@/lib/supabase/client";
import type { SubmissionViewData } from "./api";

interface Item {
  submission: SubmissionViewData;
  content: Record<string, unknown>;
  links: string[];
  learnerId: string;
  /** Course submissions: the deliverables or tasks the answers respond to, in slot order. */
  prompts?: string[] | null;
  criteria: Array<{ id: string; label: string; descriptor: string; minScore: number }>;
}

/** Admin reviewer queue. The server gate (adminOnly) is the real protection; this page only shows what the API returns. */
export function ReviewQueue() {
  const { data, state, reload } = useAdmin<{ items: Item[] }>("/api/mastery/review");
  if (state === "loading") return <Skeleton className="h-40" />;
  if (state === "offline") return <StateView tone="warning" title="Reviewer queue needs an account" body="Not available in offline mode." />;
  if (state === "error" || !data) return <StateView tone="warning" title="Reviewer queue unavailable" body="Reviewers are the people listed in ADMIN_EMAILS. If that is you, sign in and reload." />;
  if (data.items.length === 0) return <StateView title="Nothing is waiting" body="Submissions that need a person appear here." />;
  return (
    <ul className="space-y-6" data-testid="review-queue">
      {data.items.map((it) => <ReviewCard key={it.submission.id} item={it} onDone={reload} />)}
    </ul>
  );
}

function ReviewCard({ item, onDone }: { item: Item; onDone: () => void }) {
  const [scores, setScores] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function openFile() {
    const res = await fetch(`/api/mastery/submissions/${item.submission.id}/file`, { headers: await authHeader() }).catch(() => null);
    const out = (await res?.json().catch(() => null)) as { url?: string } | null;
    if (res?.ok && out?.url) window.open(out.url, "_blank", "noopener,noreferrer");
    else setErr("The file link could not be created.");
  }

  async function act(decision: "approve" | "revise" | "reject") {
    setBusy(true);
    setErr(null);
    const body = { decision, note, scores: Object.fromEntries(Object.entries(scores).filter(([, v]) => v !== "").map(([k, v]) => [k, Math.min(1, Math.max(0, Number(v)))])) };
    const res = await fetch(`/api/mastery/review/${item.submission.id}`, { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeader()) }, body: JSON.stringify(body) }).catch(() => null);
    const out = (await res?.json().catch(() => null)) as { message?: string } | null;
    setBusy(false);
    if (res?.ok) onDone();
    else setErr(out?.message ?? "The verdict was not recorded.");
  }

  return (
    <li className="space-y-4 rounded-lg bg-surface p-5 shadow-1">
      <div>
        <h2 className="text-[17px] font-[650] text-ink">{item.submission.title} <span className="font-normal text-ink-3">· revision {item.submission.revisionNo}</span></h2>
        <p className="text-[13px] text-ink-3">Required checks passed. {item.submission.reasons.join(" ")}</p>
      </div>
      <div>
        {item.prompts && item.prompts.length > 0 && (
          <>
            <h3 className="text-[14px] font-semibold text-ink">What the course asked for (answers d1, d2 or t1, t2 follow this order)</h3>
            <ol className="mb-3 mt-1 list-decimal space-y-1 pl-5 text-[14px] text-ink-2">{item.prompts.map((p) => <li key={p}>{p}</li>)}</ol>
          </>
        )}
        <h3 className="text-[14px] font-semibold text-ink">Learner&apos;s answers (untrusted text)</h3>
        <pre className="mt-1 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-md bg-surface-2 p-3 text-[12.5px] leading-5 text-ink-2" tabIndex={0}>{JSON.stringify(item.content, null, 2)}</pre>
        {item.links.length > 0 && <ul className="mt-2 list-disc pl-5 text-[14px] text-ink-2">{item.links.map((l) => <li key={l} className="break-all">{l} (not opened by Providia; open with care)</li>)}</ul>}
        {item.submission.hasFile && <div className="mt-2"><Button size="sm" variant="secondary" onClick={openFile}>Open attached file (link lasts a minute)</Button></div>}
      </div>
      <fieldset className="space-y-3">
        <legend className="text-[14px] font-semibold text-ink">Score each criterion from 0 to 1 (approval needs every minimum met)</legend>
        {item.criteria.map((c) => (
          <TextField key={c.id} label={`${c.label} (minimum ${c.minScore})`} hint={c.descriptor} inputMode="decimal" value={scores[c.id] ?? ""} onChange={(e) => setScores((s) => ({ ...s, [c.id]: e.target.value }))} />
        ))}
      </fieldset>
      <TextArea label="Note to the learner (required for revise or reject)" value={note} onChange={(e) => setNote(e.target.value)} />
      {err && <p role="alert" className="text-[14px] text-danger">{err}</p>}
      <div className="flex flex-wrap gap-3">
        <Button loading={busy} onClick={() => act("approve")}>Approve</Button>
        <Button variant="secondary" loading={busy} onClick={() => act("revise")}>Ask for a revision</Button>
        <Button variant="danger" loading={busy} onClick={() => act("reject")}>Reject</Button>
      </div>
    </li>
  );
}
