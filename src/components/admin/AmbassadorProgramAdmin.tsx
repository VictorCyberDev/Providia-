"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { authHeader } from "@/lib/supabase/client";
import { useAdmin } from "@/lib/adminApi";
import { LoadState, PageHead, when } from "./parts";
import { Panel } from "./Panel";

type AmbassadorRow = {
  id: string;
  status: "applied" | "approved" | "active" | "paused" | "rejected";
  institution: string;
  country: string | null;
  role?: string;
  program?: string;
  profileUrl?: string;
  primaryChannel?: string;
  audienceSize?: string;
  experience?: string;
  motivation?: string;
  first30Days?: string;
  heardAbout?: string;
  source?: Record<string, string>;
  appliedAt: string;
  decidedAt?: string | null;
  activatedAt?: string | null;
  note?: string | null;
  visits?: number;
  signups?: number;
  activated?: number;
  outcomes?: number;
};

async function transition(id: string, to: AmbassadorRow["status"]) {
  const res = await fetch("/api/partners/admin/ambassadors", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authHeader()) },
    body: JSON.stringify({ action: "transition", id, to }),
  }).catch(() => null);
  const json = (await res?.json().catch(() => null)) as { error?: string } | null;
  return { ok: Boolean(res?.ok), error: json?.error };
}

function metric(value: number) {
  return Number.isFinite(value) ? value.toLocaleString("en-GB") : "0";
}

export function AmbassadorProgramAdmin() {
  const { data, state, reload } = useAdmin<{ ambassadors: AmbassadorRow[] }>("/api/partners/admin/ambassadors");
  const [filter, setFilter] = useState<"all" | AmbassadorRow["status"]>("all");
  const [busy, setBusy] = useState<string | null>(null);
  const rows = data?.ambassadors ?? [];

  const summary = useMemo(() => ({
    applications: rows.length,
    awaiting: rows.filter((r) => r.status === "applied").length,
    active: rows.filter((r) => r.status === "active").length,
    visits: rows.reduce((n, r) => n + Number(r.visits ?? 0), 0),
    signups: rows.reduce((n, r) => n + Number(r.signups ?? 0), 0),
    activated: rows.reduce((n, r) => n + Number(r.activated ?? 0), 0),
    outcomes: rows.reduce((n, r) => n + Number(r.outcomes ?? 0), 0),
  }), [rows]);

  const visible = filter === "all" ? rows : rows.filter((r) => r.status === filter);

  const move = async (row: AmbassadorRow, to: AmbassadorRow["status"]) => {
    setBusy(row.id);
    const result = await transition(row.id, to);
    setBusy(null);
    if (!result.ok) {
      toast(`Could not move ambassador to ${to}${result.error ? `: ${result.error.replace(/_/g, " ")}` : ""}.`, { tone: "error" });
      return;
    }
    toast(`Ambassador moved to ${to}.`);
    reload();
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHead
        title="Ambassador program"
        sub="Review applicants, control status and measure attributed visits, signups, activation and outcomes. No referred-user identities are exposed here."
      />
      <LoadState state={state} />

      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-7">
            {[
              ["Applications", summary.applications],
              ["Awaiting review", summary.awaiting],
              ["Active", summary.active],
              ["Tracked visits", summary.visits],
              ["Signups", summary.signups],
              ["Activated", summary.activated],
              ["Outcomes", summary.outcomes],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-xl border border-line bg-surface p-4 shadow-1">
                <div className="text-[12px] text-ink-3">{label}</div>
                <div className="mt-1 text-[24px] font-[680]">{metric(Number(value))}</div>
              </div>
            ))}
          </div>

          <Panel title="Program health">
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              <span className="text-ink-3">Filter:</span>
              {(["all", "applied", "approved", "active", "paused", "rejected"] as const).map((s) => (
                <Button key={s} size="sm" variant={filter === s ? "secondary" : "quiet"} onClick={() => setFilter(s)}>
                  {s === "all" ? "All" : s[0].toUpperCase() + s.slice(1)}
                </Button>
              ))}
              <Link className="ml-auto font-semibold text-accent-soft-ink underline" href="/partners/ambassador" target="_blank">
                Open live application ↗
              </Link>
            </div>
          </Panel>

          <div className="flex flex-col gap-4">
            {visible.length === 0 ? (
              <Panel title="Applications">
                <p className="text-[14px] text-ink-3">No applications match this filter. The live application is at /partners/ambassador.</p>
              </Panel>
            ) : (
              visible.map((a) => (
                <article key={a.id} className="rounded-2xl border border-line bg-surface p-5 shadow-1 md:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-[19px] font-[680]">{a.institution}</h2>
                        <Badge>{a.status}</Badge>
                      </div>
                      <p className="mt-1 text-[13px] text-ink-3">
                        {[a.role, a.program, a.country].filter(Boolean).join(" · ") || "Legacy application"} · Applied {when(a.appliedAt)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {a.status === "applied" && <Button size="sm" disabled={busy === a.id} onClick={() => void move(a, "approved")}>Approve</Button>}
                      {a.status === "applied" && <Button size="sm" variant="quiet" disabled={busy === a.id} onClick={() => void move(a, "rejected")}>Reject</Button>}
                      {a.status === "approved" && <Button size="sm" disabled={busy === a.id} onClick={() => void move(a, "active")}>Activate</Button>}
                      {a.status === "active" && <Button size="sm" variant="secondary" disabled={busy === a.id} onClick={() => void move(a, "paused")}>Pause</Button>}
                      {a.status === "paused" && <Button size="sm" disabled={busy === a.id} onClick={() => void move(a, "active")}>Resume</Button>}
                      <Link className="inline-flex items-center px-2 text-[13px] font-semibold underline" href={`/admin/people/ambassadors/${a.id}`}>View dashboard</Link>
                    </div>
                  </div>

                  <div className="mt-5 grid gap-2 sm:grid-cols-4">
                    <div className="rounded-xl bg-surface-2 p-3"><div className="text-[11px] text-ink-3">Visits</div><div className="mt-1 text-[19px] font-semibold">{metric(Number(a.visits ?? 0))}</div></div>
                    <div className="rounded-xl bg-surface-2 p-3"><div className="text-[11px] text-ink-3">Signups</div><div className="mt-1 text-[19px] font-semibold">{metric(Number(a.signups ?? 0))}</div></div>
                    <div className="rounded-xl bg-surface-2 p-3"><div className="text-[11px] text-ink-3">Activated</div><div className="mt-1 text-[19px] font-semibold">{metric(Number(a.activated ?? 0))}</div></div>
                    <div className="rounded-xl bg-surface-2 p-3"><div className="text-[11px] text-ink-3">Outcomes</div><div className="mt-1 text-[19px] font-semibold">{metric(Number(a.outcomes ?? 0))}</div></div>
                  </div>

                  {(a.primaryChannel || a.audienceSize || a.profileUrl) && (
                    <div className="mt-5 grid gap-4 md:grid-cols-3">
                      <div><div className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">Primary channel</div><div className="mt-1 text-[14px]">{a.primaryChannel || "Not supplied"}</div></div>
                      <div><div className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">Audience / community</div><div className="mt-1 text-[14px]">{a.audienceSize || "Not supplied"}</div></div>
                      <div><div className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">Public profile</div><div className="mt-1 text-[14px]">{a.profileUrl ? <a className="text-accent-soft-ink underline" href={a.profileUrl} target="_blank" rel="noreferrer">Open profile ↗</a> : "Not supplied"}</div></div>
                    </div>
                  )}

                  {(a.experience || a.motivation || a.first30Days) && (
                    <div className="mt-5 grid gap-4 lg:grid-cols-3">
                      <div className="rounded-xl border border-line p-4"><div className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">Experience</div><p className="mt-2 whitespace-pre-wrap text-[14px] leading-6 text-ink-2">{a.experience || "Legacy application"}</p></div>
                      <div className="rounded-xl border border-line p-4"><div className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">Why Providia</div><p className="mt-2 whitespace-pre-wrap text-[14px] leading-6 text-ink-2">{a.motivation || "Not supplied"}</p></div>
                      <div className="rounded-xl border border-line p-4"><div className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">First 30 days</div><p className="mt-2 whitespace-pre-wrap text-[14px] leading-6 text-ink-2">{a.first30Days || "Legacy application"}</p></div>
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-ink-3">
                    {a.heardAbout && <span>Heard about: {a.heardAbout}</span>}
                    {a.source?.utm_source && <span>Source: {a.source.utm_source}</span>}
                    {a.source?.utm_campaign && <span>Campaign: {a.source.utm_campaign}</span>}
                    {a.source?.utm_medium && <span>Medium: {a.source.utm_medium}</span>}
                  </div>
                </article>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
