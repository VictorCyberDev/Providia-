"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { useAdmin } from "@/lib/adminApi";
import { LoadState, PageHead, Table } from "./parts";
import { Panel } from "./Panel";

type Artifact = { id: string; lane: string; artifact_type: string; artifact_id: string; region: string | null; status: string; objective: string | null; predicted_signups: number; predicted_plus: number; actual_signups: number; actual_plus: number; revenue_minor: number; metadata: Record<string, unknown>; created_at: string; engine_id?: string | null };
type Prospect = { id: string; prospect_type: string; name: string; organization: string | null; country: string | null; confidence: number; why_fit: string | null; proposed_offer: string | null; sponsored_seat_angle: string | null; estimated_value_minor: number | null; follow_up_angle: string | null; draft_subject: string | null; stage: string; engine_id?: string | null };
type Engine = { id: string; engine_key: string; name: string; portfolio: string; product: string; market: string; channel: string; funnel_stage: string; status: string; expected_signup_value: number; expected_plus_value: number; execution_cost: number; confidence: number; manual_weight: number; observed_conversion_rate: number | null; last_run_at: string | null; verdict: string | null; next_action: string | null };
type Allocation = { id: string; engine_id: string; rank: number; score: number; capacity_share: number | null; action: string | null; rationale: string | null; expected_signups: number; expected_plus: number; status: string };
type CompetitorSignal = { id: string; signal_type: string; headline: string; impact_hypothesis: string | null; response_action: string | null; confidence: number; status: string; observed_at: string; competitor: null | { name: string; slug: string } };
type ToolDef = { id: string; slug: string; name: string; description: string; category: string; status: string; product_target: string; conversion_goal: string; engine_id: string | null };
type MissionTemplate = { id: string; mission_key: string; name: string; objective: string; target_metric: string; default_target: number; points: number; status: string; engine_id: string | null };
type Data = {
  goal: null | { name: string; starts_on: string; ends_on: string; baseline_signups: number; baseline_plus: number; target_signups: number; target_plus: number };
  latestRun: null | { id: string; run_key: string; status: string; started_at: string; completed_at: string | null };
  metric: null | { total_signups: number; total_plus: number; new_signups_since_start: number; new_plus_since_start: number; required_signups_to_date: number; required_plus_to_date: number; signup_pace_ratio: number | null; plus_pace_ratio: number | null; recommendation: string | null };
  artifacts: Artifact[];
  prospects: Prospect[];
  byLane: Record<string, number>;
  engines: Engine[];
  portfolioCounts: Record<string, number>;
  productCounts: Record<string, number>;
  allocations: Allocation[];
  competitorSignals: CompetitorSignal[];
  tools: ToolDef[];
  missionTemplates: MissionTemplate[];
  externalCredentialCount: number;
};

const pct = (n: number | null | undefined) => n == null ? "—" : `${Math.round(n * 100)}%`;
const label = (s: string) => s.replace(/[-_]/g, " ");

export function GrowthTrackerPage() {
  const { data, state } = useAdmin<Data>("/api/admin/growth-tracker");
  const commercial = data?.prospects.filter((p) => p.prospect_type !== "ambassador_prospect") ?? [];
  const ambassadors = data?.prospects.filter((p) => p.prospect_type === "ambassador_prospect") ?? [];
  const enginesById = new Map((data?.engines ?? []).map((e) => [e.id, e]));
  const portfolioTotal = data ? Object.keys(data.portfolioCounts).length : 0;
  const activeEngines = data?.engines.filter((e) => e.status === "active" || e.status === "testing").length ?? 0;
  return (
    <div className="flex flex-col gap-6">
      <PageHead title="Growth Tracker" sub="One operating system for 60 acquisition, activation, distribution, institutional and monetization engines feeding the 60-day goal." />
      <LoadState state={state} />
      {data && <>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Panel title="60-day goal"><p className="text-[22px] font-bold">12,000 signups</p><p className="text-[14px] text-ink-3">+ 2,000 Plus</p></Panel>
          <Panel title="Signups"><p className="text-[22px] font-bold">{data.metric?.new_signups_since_start ?? 0}</p><p className="text-[14px] text-ink-3">Required by now {Math.round(data.metric?.required_signups_to_date ?? 0)} · pace {pct(data.metric?.signup_pace_ratio)}</p></Panel>
          <Panel title="Plus"><p className="text-[22px] font-bold">{data.metric?.new_plus_since_start ?? 0}</p><p className="text-[14px] text-ink-3">Required by now {Math.round(data.metric?.required_plus_to_date ?? 0)} · pace {pct(data.metric?.plus_pace_ratio)}</p></Panel>
          <Panel title="Growth portfolio"><p className="text-[22px] font-bold">{activeEngines} engines</p><p className="text-[14px] text-ink-3">{portfolioTotal} portfolios · allocator controlled</p></Panel>
        </div>

        <Panel title="Daily completion gates" meta="The core daily run cannot close until every required execution lane is present; the allocator then chooses the highest-value supporting engines.">
          <div className="flex flex-wrap gap-2 text-[13px]">
            <Badge>Scholarship {data.byLane.scholarship ?? 0}/1</Badge>
            <Badge>SEO {data.byLane.seo ?? 0}/3</Badge>
            <Badge>Commercial {data.byLane.commercial ?? 0}/5</Badge>
            <Badge>Ambassadors {data.byLane.ambassador ?? 0}/1+</Badge>
            <Badge>Optimizer {data.byLane.optimizer ?? 0}/1</Badge>
          </div>
          {data.metric?.recommendation && <div className="mt-4 rounded-lg bg-surface-2 p-4"><p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">Today’s intervention</p><p className="mt-1 text-[15px] font-semibold">{data.metric.recommendation}</p></div>}
        </Panel>

        <Panel title="Engine portfolio" meta="Every engine competes for capacity on expected signup value, Plus value, confidence, observed conversion, freshness and execution cost.">
          <div className="flex flex-wrap gap-2">
            {Object.entries(data.portfolioCounts).map(([k, v]) => <Badge key={k}>{label(k)} · {v}</Badge>)}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {Object.entries(data.productCounts).map(([k, v]) => <span key={k} className="rounded-full bg-surface-2 px-3 py-1 text-[12px] text-ink-2">{label(k)} · {v}</span>)}
          </div>
        </Panel>

        <Table title={`Allocator · ${data.allocations.length} selected`} rowKey={(r) => r.id} rows={data.allocations} empty="The first scheduled Growth Run will allocate its highest-value engines here." cols={[
          { label: "#", cell: (r) => r.rank },
          { label: "Engine", cell: (r) => enginesById.get(r.engine_id)?.name ?? r.engine_id },
          { label: "Portfolio", cell: (r) => label(enginesById.get(r.engine_id)?.portfolio ?? "—") },
          { label: "Score", cell: (r) => Number(r.score).toFixed(2) },
          { label: "Expected", cell: (r) => `${Number(r.expected_signups)} signup / ${Number(r.expected_plus)} Plus` },
          { label: "Action", cell: (r) => r.action ?? "—" },
          { label: "Status", cell: (r) => <Badge>{label(r.status)}</Badge> },
        ]} />

        <Table title="Run artifacts" rowKey={(r) => r.id} rows={data.artifacts} empty="No tracker artifacts yet." cols={[
          { label: "Lane", cell: (r) => r.lane },
          { label: "Engine", cell: (r) => r.engine_id ? (enginesById.get(r.engine_id)?.name ?? "Linked") : "—" },
          { label: "Region", cell: (r) => r.region ?? "—" },
          { label: "Type", cell: (r) => r.artifact_type.replace(/_/g, " ") },
          { label: "Status", cell: (r) => <Badge>{r.status.replace(/_/g, " ")}</Badge> },
          { label: "Predicted", cell: (r) => `${Number(r.predicted_signups)} signup / ${Number(r.predicted_plus)} Plus` },
        ]} />

        <div className="grid gap-4 xl:grid-cols-2">
          <Panel title="External Credential Passport" meta="Coursera, Udemy, edX, Google, Microsoft, AWS, Cisco, university, GitHub and hackathon credentials can be recorded, verified and converted into Providia skill evidence.">
            <p className="text-[26px] font-bold">{data.externalCredentialCount}</p><p className="text-[13px] text-ink-3">credential records currently stored</p>
          </Panel>
          <Panel title="Public Tool Factory" meta="Value-first acquisition wedges tied to a growth engine and conversion objective.">
            <div className="flex flex-wrap gap-2">{data.tools.map((t) => <Badge key={t.id}>{t.name}</Badge>)}</div>
          </Panel>
        </div>

        <Table title={`Competitive intelligence · ${data.competitorSignals.length} recent signals`} rowKey={(r) => r.id} rows={data.competitorSignals} empty="No competitor signals recorded yet. The tracker will populate this every run when material changes are found." cols={[
          { label: "Competitor", cell: (r) => r.competitor?.name ?? "—" },
          { label: "Signal", cell: (r) => label(r.signal_type) },
          { label: "What changed", cell: (r) => r.headline },
          { label: "Providia implication", cell: (r) => r.impact_hypothesis ?? "—" },
          { label: "Response", cell: (r) => r.response_action ?? "—" },
          { label: "Confidence", cell: (r) => pct(Number(r.confidence)) },
        ]} />

        <Table title="Ambassador mission system" rowKey={(r) => r.id} rows={data.missionTemplates} empty="No mission templates." cols={[
          { label: "Mission", cell: (r) => r.name },
          { label: "Objective", cell: (r) => r.objective },
          { label: "Target", cell: (r) => `${Number(r.default_target)} ${label(r.target_metric)}` },
          { label: "Points", cell: (r) => r.points },
          { label: "Status", cell: (r) => <Badge>{r.status}</Badge> },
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
