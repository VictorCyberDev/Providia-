import type { ZodType } from "zod";
import * as s from "@/domain/growth/schemas";
import { demandReport, type ExistingAsset, type GrowthSignal } from "@/domain/growth/intelligence";
import { call, type GrowthRpc, type OPERATOR_RPC } from "./db";
import { scoreAndStore } from "./scoring";

type RpcName = (typeof OPERATOR_RPC)[number];

export interface VerbContext {
  rpc: GrowthRpc;
  idempotencyKey: string | null;
  body: Record<string, unknown>;
  today: string;
}

export interface VerbDef {
  /** write verbs need an idempotency key and are POST only; read verbs are POST or GET. */
  kind: "write" | "read";
  schema: ZodType;
  /** Plain verb: the single SQL function it maps to. */
  rpc?: RpcName;
  /** Compound verb: composed only of calls to allowlisted SQL functions. */
  run?: (ctx: VerbContext) => Promise<unknown>;
}

const write = (rpc: RpcName, schema: ZodType): VerbDef => ({ kind: "write", rpc, schema });
const read = (rpc: RpcName, schema: ZodType): VerbDef => ({ kind: "read", rpc, schema });

/**
 * The complete operator vocabulary. Anything not listed here does not exist: there is no verb for authentication, payments,
 * subscriptions, eligibility, learner evidence, certificates or opportunity truth, and the SQL functions behind these verbs
 * could not reach those tables even if there were.
 */
export const VERBS: Record<string, VerbDef> = {
  start_run: write("growth_api_start_run", s.startRun),
  checkpoint_run: write("growth_api_checkpoint_run", s.checkpointRun),
  read_state: read("growth_api_read_state", s.readState),
  resume: read("growth_api_read_state", s.readState),
  record_signal: write("growth_api_record_signal", s.recordSignal),
  upsert_demand_object: write("growth_api_upsert_demand_object", s.upsertDemandObject),
  record_observation: write("growth_api_record_observation", s.recordObservation),
  score_demand_object: {
    kind: "write",
    schema: s.scoreDemandObject,
    run: async ({ rpc, body, today }) => scoreAndStore(rpc, String(body.demand_object_id), String(body.as_of ?? today)),
  },
  record_decision: write("growth_api_record_decision", s.recordDecision),
  explain_decision: read("growth_api_explain_decision", s.explainDecision),
  create_content_asset: write("growth_api_create_content_asset", s.createContentAsset),
  create_content_version: write("growth_api_create_content_version", s.createContentVersion),
  approve_content_version: write("growth_api_approve_content_version", s.approveContentVersion),
  record_internal_link: write("growth_api_record_internal_link", s.recordInternalLink),
  enqueue_distribution_job: write("growth_api_enqueue_distribution_job", s.enqueueDistributionJob),
  next_distribution_jobs: read("growth_api_next_distribution_jobs", s.nextDistributionJobs),
  record_distribution_result: write("growth_api_record_distribution_result", s.recordDistributionResult),
  upsert_partner: write("growth_api_upsert_partner", s.upsertPartner),
  record_outreach: write("growth_api_record_outreach", s.recordOutreach),
  record_hypothesis: write("growth_api_record_hypothesis", s.recordHypothesis),
  record_experiment: write("growth_api_record_experiment", s.recordExperiment),
  record_experiment_outcome: write("growth_api_record_experiment_outcome", s.recordExperimentOutcome),
  record_referral_event: write("growth_api_record_referral_event", s.recordReferralEvent),
  list_signals: read("growth_api_list_signals", s.listSignals),
  list_demand_objects: read("growth_api_list_demand_objects", s.listDemandObjects),
  list_observations: read("growth_api_list_observations", s.listObservations),
  demand_report: {
    kind: "read",
    schema: s.demandReportBody,
    run: async ({ rpc, body, today }) => {
      const to = String(body.to ?? today);
      const from = String(body.from ?? new Date(Date.parse(`${to}T00:00:00Z`) - 30 * 86_400_000).toISOString().slice(0, 10));
      const signals = await call<GrowthSignal[]>(rpc, "growth_api_list_signals", { p: { from, to, limit: 5000 } });
      const assets = (body.assets as ExistingAsset[] | undefined) ?? [];
      return { window: { from, to }, report: demandReport(signals, assets, to), signalCount: signals.length };
    },
  },
};

export const WRITE_VERBS = Object.entries(VERBS).filter(([, v]) => v.kind === "write").map(([k]) => k);
