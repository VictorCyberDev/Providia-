"use client";

import { Activity, AlertTriangle, CheckCircle2, Database, ShieldCheck } from "lucide-react";
import { ago, useAdmin } from "@/lib/adminApi";
import { Panel } from "./Panel";

type HealthStatus = "healthy" | "attention" | "critical";

type ControlRoomData = {
  generatedAt: string;
  domain: { providers: number; programmes: number; cycles: number };
  editorial: {
    total: number;
    strictVerified: number;
    states: Record<string, number>;
    reverifyRequired: number;
    sourceUnavailable: number;
    cyclesWithEvidence: number;
    provenanceCoverage: number;
  };
  provenance: {
    sources: number;
    activeSources: number;
    unavailableSources: number;
    snapshots: number;
    evidence: number;
    tiers: Record<string, number>;
  };
  change: {
    events: number;
    pendingMaterial: number;
    reviews: number;
    recent: Array<{ id: number; cycle_id: string; fact_key: string; materiality: string; detected_at: string }>;
  };
  reliability: { errors24: number; errors7: number };
  collector: {
    changedAt: string | null;
    deployedAt: string | null;
    changedAgeHours: number | null;
    deployedAgeHours: number | null;
  };
  checks: Array<{
    key: string;
    label: string;
    status: HealthStatus;
    value: number | null;
    unit?: string;
    detail: string;
  }>;
};

function Metric({ label, value, sub }: { label: string; value: string | number; sub: string }) {
  return (
    <div className="rounded-lg bg-surface p-4 shadow-1">
      <p className="text-[13px] text-ink-3">{label}</p>
      <p className="tabular mt-1 text-[26px] font-[720] tracking-[-0.02em] text-ink">{value}</p>
      <p className="mt-0.5 text-[12px] leading-4 text-ink-3">{sub}</p>
    </div>
  );
}

const stateLabel = (state: string) => state.replaceAll("_", " ");

const statusMeta: Record<HealthStatus, { label: string; icon: typeof CheckCircle2; className: string }> = {
  healthy: { label: "Healthy", icon: CheckCircle2, className: "text-success" },
  attention: { label: "Attention", icon: AlertTriangle, className: "text-warning" },
  critical: { label: "Critical", icon: AlertTriangle, className: "text-danger" },
};

export function ControlRoom() {
  const { data, state, reload } = useAdmin<ControlRoomData>("/api/admin/control-room");

  if (state === "offline") {
    return (
      <div className="flex flex-col gap-4">
        <Header />
        <p className="rounded-md bg-surface-2 px-4 py-3 text-[14px] text-ink-3">Control Room data appears when Providia is connected to Supabase.</p>
      </div>
    );
  }

  if (state === "error") {
    return (
      <div className="flex flex-col gap-4">
        <Header />
        <div className="flex items-center justify-between gap-4 rounded-md bg-warning-soft px-4 py-3 text-[14px] text-warning">
          <span>Couldn’t load operating intelligence.</span>
          <button type="button" onClick={reload} className="font-semibold underline underline-offset-2">Retry</button>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex flex-col gap-4">
        <Header />
        <p className="text-[14px] text-ink-3">Loading operating intelligence…</p>
      </div>
    );
  }

  const overall: HealthStatus = data.checks.some((c) => c.status === "critical")
    ? "critical"
    : data.checks.some((c) => c.status === "attention")
      ? "attention"
      : "healthy";
  const OverallIcon = statusMeta[overall].icon;

  return (
    <div className="flex flex-col gap-6">
      <Header />

      <section aria-label="Operating posture" className="flex flex-col gap-3 rounded-xl bg-surface p-5 shadow-1 md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-3">
          <span className={`mt-0.5 inline-flex size-10 items-center justify-center rounded-full bg-surface-2 ${statusMeta[overall].className}`}>
            <OverallIcon aria-hidden className="size-5" strokeWidth={1.8} />
          </span>
          <div>
            <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">Operating posture</p>
            <p className="mt-0.5 text-[22px] font-[700] tracking-[-0.02em] text-ink">{statusMeta[overall].label}</p>
            <p className="mt-1 text-[13px] text-ink-3">Read-only control plane · generated {ago(data.generatedAt)}</p>
          </div>
        </div>
        <button type="button" onClick={reload} className="h-10 self-start rounded-sm bg-surface-2 px-4 text-[14px] font-semibold text-ink-2 hover:bg-surface-3 md:self-center">
          Refresh
        </button>
      </section>

      <section aria-label="Domain inventory" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Metric label="Providers" value={data.domain.providers} sub="Canonical M2 domain" />
        <Metric label="Programmes" value={data.domain.programmes} sub="Canonical M2 domain" />
        <Metric label="Cycles" value={data.domain.cycles} sub="Canonical M2 domain" />
        <Metric label="Strict verified" value={data.editorial.strictVerified} sub="M3 verification gate" />
        <Metric label="Provenance coverage" value={`${data.editorial.provenanceCoverage}%`} sub={`${data.editorial.cyclesWithEvidence} cycles with evidence`} />
        <Metric label="Errors · 24 h" value={data.reliability.errors24} sub={`${data.reliability.errors7} in 7 days`} />
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel title="Operating checks" meta="Deterministic signals from collector, runtime telemetry and M3 trust state. No state is mutated from this dashboard.">
          <ul className="flex flex-col divide-y divide-line">
            {data.checks.map((check) => {
              const meta = statusMeta[check.status];
              const Icon = meta.icon;
              return (
                <li key={check.key} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                  <Icon aria-hidden className={`mt-0.5 size-[18px] shrink-0 ${meta.className}`} strokeWidth={1.8} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-[14px] font-semibold text-ink">{check.label}</p>
                      <span className="tabular text-[13px] font-semibold text-ink-2">{check.value ?? "–"}{check.value !== null && check.unit ? ` ${check.unit}` : ""}</span>
                    </div>
                    <p className="mt-0.5 text-[13px] leading-5 text-ink-3">{check.detail}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>

        <Panel title="Trust pipeline" meta="Current M3 provenance inventory and editorial state.">
          <div className="grid grid-cols-2 gap-3">
            <Metric label="Sources" value={data.provenance.sources} sub={`${data.provenance.activeSources} active`} />
            <Metric label="Snapshots" value={data.provenance.snapshots} sub="Immutable fetches" />
            <Metric label="Evidence" value={data.provenance.evidence} sub="Fact-level records" />
            <Metric label="Re-verify" value={data.editorial.reverifyRequired} sub="Cycles waiting" />
          </div>
          <div className="mt-4 border-t border-line pt-4">
            <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.05em] text-ink-3">Editorial states</p>
            <ul className="flex flex-col gap-1.5">
              {Object.entries(data.editorial.states).sort(([a], [b]) => a.localeCompare(b)).map(([name, value]) => (
                <li key={name} className="flex items-center justify-between text-[14px]">
                  <span className="capitalize text-ink-2">{stateLabel(name)}</span>
                  <span className="tabular font-semibold text-ink">{value}</span>
                </li>
              ))}
            </ul>
          </div>
        </Panel>

        <Panel title="Material change queue" meta={`${data.change.events} recorded change events · ${data.change.reviews} review ledger entries`}>
          {data.change.recent.length === 0 ? (
            <div className="flex items-center gap-2 text-[14px] text-ink-3">
              <ShieldCheck aria-hidden className="size-[18px] text-success" strokeWidth={1.8} />
              No unresolved material or critical changes.
            </div>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {data.change.recent.map((change) => (
                <li key={change.id} className="grid gap-1 py-3 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,1fr)_auto] md:gap-x-4">
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-semibold text-ink">{change.cycle_id}</p>
                    <p className="text-[13px] text-ink-3">{stateLabel(change.fact_key)} · {change.materiality}</p>
                  </div>
                  <span className="text-[12px] text-ink-3 md:text-right">{ago(change.detected_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Data-plane freshness" meta="Operational timestamps are displayed, not inferred into verification truth.">
          <ul className="flex flex-col gap-3 text-[14px]">
            <li className="flex items-start gap-3">
              <Activity aria-hidden className="mt-0.5 size-[18px] shrink-0 text-accent" strokeWidth={1.8} />
              <div><p className="font-semibold text-ink">Collector state changed</p><p className="text-ink-3">{data.collector.changedAt ? ago(data.collector.changedAt) : "No timestamp"}</p></div>
            </li>
            <li className="flex items-start gap-3">
              <Database aria-hidden className="mt-0.5 size-[18px] shrink-0 text-accent" strokeWidth={1.8} />
              <div><p className="font-semibold text-ink">Collector deployed</p><p className="text-ink-3">{data.collector.deployedAt ? ago(data.collector.deployedAt) : "No timestamp"}</p></div>
            </li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}

function Header() {
  return (
    <header>
      <p className="mb-1 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.07em] text-accent-soft-ink">
        <ShieldCheck aria-hidden className="size-4" strokeWidth={1.8} />
        Milestone 4
      </p>
      <h1 className="text-[28px] font-[720] leading-[34px] tracking-[-0.03em] text-ink">Control Room</h1>
      <p className="mt-1 max-w-[820px] text-[15px] leading-6 text-ink-3">One operating view across canonical opportunity inventory, M3 editorial trust, provenance health, material changes, collector freshness and runtime reliability.</p>
    </header>
  );
}
