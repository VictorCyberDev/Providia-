"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { useAdmin } from "@/lib/adminApi";
import { LoadState, PageHead, Table } from "./parts";
import { Panel } from "./Panel";

type Artifact = { id: string; lane: string; artifact_type: string; artifact_id: string; region: string | null; status: string; objective: string | null; predicted_signups: number; predicted_plus: number; actual_signups: number; actual_plus: number; revenue_minor: number; metadata: Record<string, unknown>; created_at: string };
type Prospect = { id: string; prospect_type: string; name: string; organization: string | null; country: string | null; confidence: number; why_fit: string | null; proposed_offer: string | null; sponsored_seat_angle: string | null; estimated_value_minor: number | null; follow_up_angle: string | null; draft_subject: string | null; stage: string };
type Data = {
  goal: null | { name: string; starts_on: string; ends_on: string; baseline_signups: number; baseline_plus: number; target_signups: number; target_plus: number };
  latestRun: null | { id: string; run_key: string; status: string; started_at: string; completed_at: string | null };
  metric: null | { total_signups: number; total_plus: number; new_signups_since_start: number; new_plus_since_start: number; required_signups_to_date: number; required_plus_to_date: number; signup_pace_ratio: number | null; plus_pace_ratio: number | null; recommendation: string | null };
  artifacts: Artifact[];
  prospects: Prospect[];
  byLane: Record<string, number>;
};

const pct = (n: number | null | undefined) => n == null ? "—" : `${Math.round(n * 100)}%`;

export function GrowthTrackerPage() {
  const { data, state } = useAdmin<Data>("/api/admin/growth-tracker");
  const commercial = data?.prospects.filter((p) => p.prospect_type !== "ambassador_prospect") ?? [];
  const ambassadors = data?.prospects.filter((p) => p.prospect_type === "ambassador_prospect") ?? [];
  return (
    <div className="flex flex-col gap-6">
      <PageHead title="Growth Tracker" sub="One daily control plane for scholarship publication, global SEO, commercial outreach, ambassadors and the 60-day growth intervention." />
      <LoadState state={state} />
      {data && <>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Panel title="60-day goal"><p className="text-[22px] font-bold">12,000 signups</p><p className="text-[14px] text-ink-3">+ 2,000 Plus</p></Panel>
          <Panel title="Signups"><p className="text-[22px] font-bold">{data.metric?.new_signups_since_start ?? 0}</p><p className="text-[14px] text-ink-3">Required by now {Math.round(data.metric?.required_signups_to_date ?? 0)} · pace {pct(data.metric?.signup_pace_ratio)}</p></Panel>
          <Panel title="Plus"><p className="text-[22px] font-bold">{data.metric?.new_plus_since_start ?? 0}</p><p className="text-[14px] text-ink-3">Required by now {Math.round(data.metric?.required_plus_to_date ?? 0)} · pace {pct(data.metric?.plus_pace_ratio)}</p></Panel>
          <Panel title="Latest run"><p className="text-[15px] font-semibold">{data.latestRun?.run_key ?? "Not started"}</p><p className="mt-1 text-[14px] text-ink-3">{data.latestRun?.status ?? "waiting"}</p></Panel>
        </div>

        <Panel title="Daily completion gates" meta="The run cannot close until every required lane is present.">
          <div className="flex flex-wrap gap-2 text-[13px]">
            <Badge>Scholarship {data.byLane.scholarship ?? 0}/1</Badge>
            <Badge>SEO {data.byLane.seo ?? 0}/3</Badge>
            <Badge>Commercial {data.byLane.commercial ?? 0}/5</Badge>
            <Badge>Ambassadors {data.byLane.ambassador ?? 0}/1+</Badge>
            <Badge>Optimizer {data.byLane.optimizer ?? 0}/1</Badge>
          </div>
          {data.metric?.recommendation && <div className="mt-4 rounded-lg bg-surface-2 p-4"><p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">Today’s intervention</p><p className="mt-1 text-[15px] font-semibold">{data.metric.recommendation}</p></div>}
        </Panel>

        <Table title="Run artifacts" rowKey={(r) => r.id} rows={data.artifacts} empty="No tracker artifacts yet." cols={[
          { label: "Lane", cell: (r) => r.lane },
          { label: "Region", cell: (r) => r.region ?? "—" },
          { label: "Type", cell: (r) => r.artifact_type.replace(/_/g, " ") },
          { label: "Status", cell: (r) => <Badge>{r.status.replace(/_/g, " ")}</Badge> },
          { label: "Objective", cell: (r) => r.objective ?? "—" },
          { label: "Predicted", cell: (r) => `${Number(r.predicted_signups)} signup / ${Number(r.predicted_plus)} Plus` },
        ]} />

        <Table title={`Commercial prospects · ${commercial.length}`} rowKey={(r) => r.id} rows={commercial} empty="No commercial prospects in this run." cols={[
          { label: "Prospect", cell: (r) => <Link className="font-semibold underline-offset-2 hover:underline" href={`/admin/growth/prospects/${r.id}`}>{r.name}</Link> },
          { label: "Why chosen", cell: (r) => r.why_fit ?? "—" },
          { label: "Offer", cell: (r) => r.proposed_offer ?? "—" },
          { label: "Sponsored seats", cell: (r) => r.sponsored_seat_angle ?? "—" },
          { label: "Draft", cell: (r) => r.draft_subject ?? "—" },
          { label: "Stage", cell: (r) => <Badge>{r.stage.replace(/_/g, " ")}</Badge> },
        ]} />

        <Table title={`Campus ambassador prospects · ${ambassadors.length}`} rowKey={(r) => r.id} rows={ambassadors} empty="No ambassador prospects in this run." cols={[
          { label: "Candidate", cell: (r) => <Link className="font-semibold underline-offset-2 hover:underline" href={`/admin/growth/prospects/${r.id}`}>{r.name}</Link> },
          { label: "Organization", cell: (r) => r.organization ?? "—" },
          { label: "Why chosen", cell: (r) => r.why_fit ?? "—" },
          { label: "Confidence", cell: (r) => pct(Number(r.confidence)) },
          { label: "Draft", cell: (r) => r.draft_subject ?? "—" },
        ]} />
      </>}
    </div>
  );
}
