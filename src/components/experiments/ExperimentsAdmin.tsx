"use client";
import { useAdmin } from "@/lib/adminApi";
import { Panel } from "@/components/admin/Panel";

interface Guardrail { key: string; kind: string; metric: string; maxAbsoluteHarm: number; minExposurePerVariant: number }
interface Analysis {
  recommendation: string;
  blocking: boolean;
  isInterim: boolean;
  informationFraction: number;
  winner: string | null;
  reasons: string[];
  counts: Record<string, { exposed: number; converted: number }>;
  asOf: string;
}
interface Decision { id: string; decision: string; decidedAt: string; decidedBy: string; hypothesisOutcome: string; overrideReason: string | null; observationIds: string[]; growthDecisionId: string | null }
interface Outcome { variant: string; metric: string; sampleSize: number; value: number; observedOn: string; result: string }
interface Experiment {
  id: string;
  key: string;
  name: string;
  status: string;
  surface: string | null;
  area: string | null;
  unit: string | null;
  hypothesis: { statement: string; status: string; prediction: { direction: string; minEffect: number } | null } | null;
  primaryMetric: string;
  guardrails: Guardrail[];
  variants: Array<{ key: string; label: string; weight: number; isControl: boolean }> | null;
  sample: { minPerVariant: number | null; plannedPerVariant: number | null; minDurationDays: number | null; maxDurationDays: number | null };
  alpha: { level: number; spending: string; maxLooks: number };
  startedAt: string | null;
  endedAt: string | null;
  stopKind: string | null;
  stopReason: string | null;
  latestAnalysis: Analysis | null;
  outcomes: Outcome[];
  decisions: Decision[];
  exposed: number;
}
interface Learned {
  total: number;
  adopt: Array<{ experimentKey: string; statement: string }>;
  keepControl: Array<{ experimentKey: string; statement: string }>;
  unresolved: Array<{ experimentKey: string; statement: string; kind: string }>;
  prioritisation: { byArea: Array<{ area: string; conclusive: number; unresolved: number }>; areasWithNoEvidence: string[] };
}
interface Payload { experiments: Experiment[]; learned: Learned }

const pct = (v: number) => `${(v * 100).toFixed(2)}%`;
const date = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "not yet");
const STATUS_TEXT: Record<string, string> = { planned: "Planned (not started)", running: "Running", stopped: "Stopped", completed: "Completed" };

/** Admin › Experiments. Read-only: status, hypotheses, guardrails, analysis numbers, outcomes, decisions and what was learned. */
export function ExperimentsAdmin() {
  const { data, state } = useAdmin<Payload>("/api/experiments/admin");
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-[28px] font-[720] leading-[34px] tracking-[-0.03em] text-ink">Experiments</h1>
        <p className="mt-1 text-[15px] text-ink-3">
          Every experiment is pre-registered before it starts: hypothesis, primary metric, guardrails, minimum sample and duration. Nothing is shipped below the minimum sample, and nothing here changes what is true. This page is read-only.
        </p>
      </header>
      {state === "loading" && <p role="status" className="text-[15px] text-ink-3">Loading experiments…</p>}
      {state === "offline" && <p className="text-[15px] text-ink-3">Supabase is not configured in this build, so there is nothing to show.</p>}
      {state === "error" && <p role="alert" className="text-[15px] text-ink-3">The experiments could not be loaded. Try again in a minute.</p>}
      {data && (
        <>
          <Panel id="learned" title="What we learned" meta={`${data.learned.total} recorded decision${data.learned.total === 1 ? "" : "s"}. Inconclusive results are listed as "no conclusion", never as "no effect".`}>
            {data.learned.total === 0 ? (
              <p className="text-[15px] text-ink-3">No experiment has been decided yet, so nothing has been learned. Every area is unknown.</p>
            ) : (
              <div className="flex flex-col gap-4">
                {data.learned.adopt.length > 0 && (
                  <section aria-labelledby="learned-adopt">
                    <h3 id="learned-adopt" className="text-[15px] font-semibold">Adopted</h3>
                    <ul className="mt-1 flex list-disc flex-col gap-1 pl-5 text-[14px] text-ink-2">
                      {data.learned.adopt.map((l) => <li key={l.experimentKey}>{l.statement}</li>)}
                    </ul>
                  </section>
                )}
                {data.learned.keepControl.length > 0 && (
                  <section aria-labelledby="learned-keep">
                    <h3 id="learned-keep" className="text-[15px] font-semibold">Keep the control</h3>
                    <ul className="mt-1 flex list-disc flex-col gap-1 pl-5 text-[14px] text-ink-2">
                      {data.learned.keepControl.map((l) => <li key={l.experimentKey}>{l.statement}</li>)}
                    </ul>
                  </section>
                )}
                {data.learned.unresolved.length > 0 && (
                  <section aria-labelledby="learned-open">
                    <h3 id="learned-open" className="text-[15px] font-semibold">No conclusion yet</h3>
                    <ul className="mt-1 flex list-disc flex-col gap-1 pl-5 text-[14px] text-ink-2">
                      {data.learned.unresolved.map((l) => <li key={`${l.experimentKey}-${l.kind}`}>{l.statement}</li>)}
                    </ul>
                  </section>
                )}
              </div>
            )}
            <p className="text-[13px] text-ink-3">
              Areas with no evidence at all: {data.learned.prioritisation.areasWithNoEvidence.length ? data.learned.prioritisation.areasWithNoEvidence.join(", ") : "none"}.
            </p>
          </Panel>

          {data.experiments.length === 0 && <p className="text-[15px] text-ink-3">No experiments have been defined.</p>}
          {data.experiments.map((e) => (
            <Panel key={e.id} id={`exp-${e.key}`} title={e.name} meta={`${e.key} · ${STATUS_TEXT[e.status] ?? e.status} · ${e.surface ?? "no surface"}${e.area ? ` (${e.area})` : ""}`}>
              {e.hypothesis && (
                <p className="text-[14px] text-ink-2">
                  <strong>Hypothesis ({e.hypothesis.status}):</strong> {e.hypothesis.statement}
                  {e.hypothesis.prediction && ` Predicted: ${e.hypothesis.prediction.direction} ${e.primaryMetric} by at least ${pct(e.hypothesis.prediction.minEffect)}.`}
                </p>
              )}
              <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-[14px] sm:grid-cols-2">
                <div><dt className="inline text-ink-3">Primary metric: </dt><dd className="inline">{e.primaryMetric}</dd></div>
                <div><dt className="inline text-ink-3">Exposed units: </dt><dd className="inline tabular">{e.exposed.toLocaleString("en-GB")}</dd></div>
                <div><dt className="inline text-ink-3">Minimum sample per variant: </dt><dd className="inline tabular">{e.sample.minPerVariant ?? "unknown"}</dd></div>
                <div><dt className="inline text-ink-3">Planned sample per variant: </dt><dd className="inline tabular">{e.sample.plannedPerVariant ?? "unknown"}</dd></div>
                <div><dt className="inline text-ink-3">Duration (min / max days): </dt><dd className="inline tabular">{e.sample.minDurationDays ?? "?"} / {e.sample.maxDurationDays ?? "?"}</dd></div>
                <div><dt className="inline text-ink-3">Alpha rule: </dt><dd className="inline">{e.alpha.level} · {e.alpha.spending === "none" ? "fixed horizon, no early wins" : `O'Brien-Fleming, up to ${e.alpha.maxLooks} looks`}</dd></div>
                <div><dt className="inline text-ink-3">Started: </dt><dd className="inline">{date(e.startedAt)}</dd></div>
                <div><dt className="inline text-ink-3">Ended: </dt><dd className="inline">{date(e.endedAt)}</dd></div>
              </dl>
              {e.stopKind && <p className="text-[14px] text-ink-2"><strong>Stopped ({e.stopKind}):</strong> {e.stopReason}</p>}

              {e.guardrails.length > 0 && (
                <table className="w-full text-left text-[13px]">
                  <caption className="mb-1 text-left text-[14px] font-semibold">Guardrails</caption>
                  <thead><tr><th scope="col" className="pr-3">Guardrail</th><th scope="col" className="pr-3">Kind</th><th scope="col" className="pr-3">Metric</th><th scope="col" className="pr-3">Stop above</th><th scope="col">Min exposure</th></tr></thead>
                  <tbody>
                    {e.guardrails.map((g) => (
                      <tr key={g.key}><td className="pr-3">{g.key}</td><td className="pr-3">{g.kind}</td><td className="pr-3">{g.metric}</td><td className="pr-3 tabular">+{(g.maxAbsoluteHarm * 100).toFixed(2)} pp</td><td className="tabular">{g.minExposurePerVariant}</td></tr>
                    ))}
                  </tbody>
                </table>
              )}

              {e.latestAnalysis ? (
                <div className="text-[14px] text-ink-2">
                  <p>
                    <strong>Latest analysis ({date(e.latestAnalysis.asOf)}):</strong> recommends <strong>{e.latestAnalysis.recommendation}</strong>
                    {e.latestAnalysis.blocking ? " (blocking: only stop is allowed)" : ""}
                    {e.latestAnalysis.winner ? `, winner ${e.latestAnalysis.winner}` : ""}. Information {Math.round(e.latestAnalysis.informationFraction * 100)}% of plan{e.latestAnalysis.isInterim ? " (interim look)" : ""}.
                  </p>
                  <ul className="mt-1 list-disc pl-5">
                    {Object.entries(e.latestAnalysis.counts).map(([k, c]) => (
                      <li key={k}>{k}: {c.converted} of {c.exposed} ({c.exposed ? pct(c.converted / c.exposed) : "no exposures"})</li>
                    ))}
                  </ul>
                  <ul className="mt-1 list-disc pl-5">{e.latestAnalysis.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
                </div>
              ) : (
                <p className="text-[14px] text-ink-3">No analysis has been recorded yet.</p>
              )}

              {e.outcomes.length > 0 && (
                <ul className="list-disc pl-5 text-[13px] text-ink-2">
                  {e.outcomes.map((o) => <li key={`${o.variant}-${o.observedOn}`}>{o.variant}: {pct(o.value)} on {o.sampleSize} units ({o.result})</li>)}
                </ul>
              )}
              {e.decisions.length > 0 && (
                <div className="text-[14px]">
                  <h3 className="font-semibold">Decisions</h3>
                  <ul className="mt-1 list-disc pl-5 text-ink-2">
                    {e.decisions.map((d) => (
                      <li key={d.id}>
                        {date(d.decidedAt)}: {d.decision} by {d.decidedBy}; hypothesis {d.hypothesisOutcome}.
                        {d.overrideReason ? ` Override reason: ${d.overrideReason}.` : ""} Supporting observations: {d.observationIds.length ? d.observationIds.join(", ") : "none cited (the analysis snapshot is the evidence)"}.
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Panel>
          ))}
        </>
      )}
    </div>
  );
}
