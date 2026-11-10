"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { authHeader } from "@/lib/supabase/client";
import { useAdmin } from "@/lib/adminApi";
import { LoadState, when } from "./parts";
import { Panel } from "./Panel";

type Notification = { id: string; event: string; recipient: string; status: string; attempts: number; maxAttempts: number; provider: string | null; accepted: boolean; deliveryState: string; lastError: string | null; nextAttemptAt: string; createdAt: string; sentAt: string | null };
type Detail = {
  id: string; status: "applied" | "approved" | "active" | "paused" | "rejected"; reference: string; appliedAt: string; decidedBy: string | null; decidedAt: string | null; note: string | null;
  name: string; email: string; institution: string; country: string; role: string; program: string; profileUrl: string; primaryChannel: string; audienceSize: string;
  experience: string; motivation: string; first30Days: string; heardAbout: string;
  history: Array<{ from: string | null; to: string; actor: string; note: string | null; at: string }>;
  notifications: Notification[];
  infoRequests: Array<{ id: string; message: string; status: string; response: string | null; requestedBy: string; requestedAt: string; answeredAt: string | null }>;
  possibleDuplicates: Array<{ id: string; status: string; institution: string; sameEmail: boolean; sameProfile: boolean }>;
  provisioning: { provisioned: boolean; missionsAssigned: number; liveCampaigns: number; approvedResources: number; links: number };
};
type Outcome = { ok?: boolean; error?: string; complete?: boolean; onboardingProvisioned?: boolean | null; emails?: Array<{ event: string; status: string }> };

const EVENT: Record<string, string> = {
  application_received_owner: "Owner: new application", application_received_applicant: "Applicant: acknowledgement", application_approved_ambassador: "Ambassador: approval email",
  application_approved_owner: "Owner: approval confirmation", application_rejected_applicant: "Applicant: decision", info_requested_applicant: "Applicant: question from the team", info_response_owner: "Owner: applicant replied",
};
const label = (s: string) => s.replace(/_/g, " ");

async function post(body: unknown): Promise<Outcome> {
  const res = await fetch("/api/partners/admin/ambassadors", { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeader()) }, body: JSON.stringify(body) }).catch(() => null);
  const j = (await res?.json().catch(() => null)) as Outcome | null;
  return { ...(j ?? {}), ok: Boolean(res?.ok) };
}

export function ApplicationReview({ id, focus }: { id: string; focus?: boolean }) {
  const { data, state, reload } = useAdmin<{ detail: Detail }>(`/api/partners/admin/ambassadors/${id}`);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");
  const [question, setQuestion] = useState("");
  const d = data?.detail;

  const run = async (fn: () => Promise<Outcome>, ok: (r: Outcome) => string) => {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    if (!r.ok) { toast(`Not done${r.error ? `: ${label(r.error)}` : ""}.`, { tone: "error" }); return; }
    toast(ok(r), r.complete === false ? { tone: "error" } : undefined);
    reload();
  };
  const approve = () => run(() => post({ action: "transition", id, to: "approved" }), (r) =>
    r.complete ? "Approved. Workspace provisioned and the approval email was accepted by the provider." : `Approved, but not complete: ${r.onboardingProvisioned === false ? "no mission was assigned. " : ""}${r.emails?.some((e) => e.status !== "sent") ? "the approval email is not sent yet and will keep retrying." : ""}`);
  const reject = () => { if (reason.trim().length < 3) { toast("Add the reason first. It is included in the email to the applicant.", { tone: "error" }); return; } void run(() => post({ action: "transition", id, to: "rejected", note: reason.trim() }), () => "Rejected. The applicant has been emailed."); };
  const ask = () => { if (question.trim().length < 10) { toast("Write the question (at least 10 characters).", { tone: "error" }); return; } void run(() => post({ action: "request_info", id, message: question.trim() }), () => "Question sent to the applicant."); setQuestion(""); };
  const resend = (nid: string) => run(() => post({ action: "resend", notificationId: nid }), () => "Queued to send again.");

  return (
    <div className="flex flex-col gap-6" data-testid="application-review">
      <LoadState state={state} />
      {d && (
        <>
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2"><h1 className="text-[24px] font-[700] tracking-[-0.02em]">{d.name}</h1><Badge>{d.status}</Badge></div>
              <p className="mt-1 text-[13px] text-ink-3">{d.email} · {d.institution}{d.country ? ` · ${d.country}` : ""} · Applied {when(d.appliedAt)} · Ref {d.reference}</p>
            </div>
            {d.status === "applied" && (
              <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={() => void approve()}>Approve + onboard</Button></div>
            )}
          </header>

          {focus && d.status === "applied" && <p role="status" className="rounded-xl border border-line bg-surface-2 p-3 text-[13px]">You opened this from the new-application email. Nothing is decided until you press a button below.</p>}

          {d.possibleDuplicates.length > 0 && (
            <div role="alert" className="rounded-xl border border-line bg-surface-2 p-4 text-[13px]"><strong>Possible duplicate identity.</strong> {d.possibleDuplicates.map((x) => <span key={x.id} className="mr-3">{x.sameEmail ? "same email" : "same profile link"} · {x.institution} · {x.status} (<a className="underline" href={`/admin/people/ambassadors/${x.id}`}>open</a>)</span>)}</div>
          )}

          <Panel title="Application">
            <dl className="grid gap-x-6 gap-y-3 text-[13px] sm:grid-cols-2">
              {([["Role", d.role], ["Programme", d.program], ["Primary channel", d.primaryChannel], ["Audience / community", d.audienceSize], ["Profile", d.profileUrl], ["Heard about us", d.heardAbout]] as const).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-[11px] text-ink-3">{k}</dt><dd className="mt-0.5 break-words">{v}</dd></div>)}
            </dl>
            <div className="mt-4 grid gap-4 md:grid-cols-3">
              {([["Experience", d.experience], ["Motivation", d.motivation], ["First 30 days", d.first30Days]] as const).map(([k, v]) => <div key={k}><div className="text-[11px] text-ink-3">{k}</div><p className="mt-1 whitespace-pre-wrap text-[13px] leading-5">{v}</p></div>)}
            </div>
          </Panel>

          {d.status === "applied" && (
            <Panel title="Decide">
              <div className="grid gap-5 md:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <label className="text-[13px] font-semibold" htmlFor="reject-reason">Reject with a reason</label>
                  <p className="text-[12px] text-ink-3">The reason is included in the email to the applicant. Keep it respectful and factual.</p>
                  <textarea id="reject-reason" className="min-h-24 rounded-lg border border-line bg-surface p-2 text-[13px]" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
                  <div><Button variant="secondary" disabled={busy} onClick={reject}>Reject and email applicant</Button></div>
                </div>
                <div className="flex flex-col gap-2">
                  <label className="text-[13px] font-semibold" htmlFor="info-question">Ask for more information</label>
                  <p className="text-[12px] text-ink-3">They get an email with a link to answer after signing in. The application stays under review.</p>
                  <textarea id="info-question" className="min-h-24 rounded-lg border border-line bg-surface p-2 text-[13px]" value={question} maxLength={1500} onChange={(e) => setQuestion(e.target.value)} />
                  <div><Button variant="secondary" disabled={busy || d.infoRequests.some((r) => r.status === "open")} onClick={ask}>Send question</Button></div>
                </div>
              </div>
            </Panel>
          )}

          {d.infoRequests.length > 0 && (
            <Panel title="Information requests">
              <ul className="flex flex-col gap-3 text-[13px]">{d.infoRequests.map((r) => <li key={r.id} className="rounded-lg bg-surface-2 p-3"><div className="text-[11px] text-ink-3">{r.requestedBy} asked {when(r.requestedAt)} · {r.status}</div><p className="mt-1 whitespace-pre-wrap">{r.message}</p>{r.response && <p className="mt-2 whitespace-pre-wrap border-l-2 border-line pl-3"><span className="text-[11px] text-ink-3">Answer {when(r.answeredAt)}</span><br />{r.response}</p>}</li>)}</ul>
            </Panel>
          )}

          <Panel title="Onboarding" meta="Provisioned means at least one mission is assigned. Referral links appear when the ambassador activates their workspace.">
            <p className="text-[13px]">{d.provisioning.provisioned ? "Provisioned" : "Not provisioned"} · {d.provisioning.missionsAssigned} missions · {d.provisioning.liveCampaigns} live campaigns · {d.provisioning.approvedResources} approved resources · {d.provisioning.links} links</p>
          </Panel>

          <Panel title="Emails" meta="Accepted means the provider took the message. Delivered, bounced and delayed come from the provider's webhook when it is connected.">
            <div className="overflow-x-auto"><table className="w-full text-left text-[12px]"><thead className="text-ink-3"><tr><th className="pb-2">Email</th><th>State</th><th>Provider</th><th>Attempts</th><th>Delivery</th><th>Last error</th><th /></tr></thead><tbody>
              {d.notifications.map((n) => <tr key={n.id} className="border-t border-line align-top"><td className="py-2 pr-2">{EVENT[n.event] ?? n.event}</td><td className="pr-2"><Badge>{label(n.status)}</Badge></td><td className="pr-2">{n.provider ?? "-"}</td><td className="pr-2">{n.attempts}/{n.maxAttempts}</td><td className="pr-2">{n.accepted ? label(n.deliveryState) : "-"}</td><td className="pr-2">{n.lastError ?? ""}{n.status === "retry_scheduled" ? ` (next ${when(n.nextAttemptAt)})` : ""}</td><td>{(n.status === "permanently_failed" || n.deliveryState === "bounced" || n.deliveryState === "complained") && <Button size="sm" variant="secondary" disabled={busy} onClick={() => void resend(n.id)}>Resend</Button>}</td></tr>)}
            </tbody></table></div>
          </Panel>

          <Panel title="Audit history">
            <ol className="flex flex-col gap-2 text-[13px]">{d.history.map((h, i) => <li key={i} className="flex flex-wrap gap-x-3"><span className="text-ink-3">{when(h.at)}</span><span>{h.from ? `${h.from} → ${h.to}` : h.to}</span><span className="text-ink-3">by {h.actor}</span>{h.note && <span>“{h.note}”</span>}</li>)}</ol>
          </Panel>
        </>
      )}
    </div>
  );
}
