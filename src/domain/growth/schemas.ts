/** zod schemas for every operator verb. Every body is validated; unknown keys are rejected (strict), so nothing unexpected reaches SQL. */
import { z } from "zod";

const slugLike = z.string().regex(/^[a-z0-9][a-z0-9._:-]{0,79}$/);
const uuid = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = (max: number) => z.string().trim().min(1).max(max);
const market = z.object({ country: slugLike.optional(), destination: slugLike.optional(), field: slugLike.optional(), audience: slugLike.optional() }).strict();
const idem = { idempotency_key: z.string().min(8).max(128).optional() };

export const LIFECYCLE = ["discover", "evaluate", "prepare", "apply", "decide", "arrive", "grow", "unknown"] as const;
export const METRICS = ["searches", "zero_results", "views", "saves", "applications", "conversions", "referrals", "content_gap", "external_mention", "other"] as const;

export const startRun = z.object({
  ...idem,
  run_key: slugLike,
  kind: z.enum(["daily", "weekly", "adhoc"]),
  plan: z.array(slugLike).min(1).max(30),
  operator_label: text(80).optional(),
}).strict();

export const checkpointRun = z.object({
  ...idem,
  run_id: uuid,
  step: slugLike.optional(),
  cursor: z.record(z.string(), z.unknown()).optional(),
  status: z.enum(["running", "paused", "failed", "abandoned"]).optional(),
  error: text(1000).optional(),
}).strict();

export const readState = z.object({ run_id: uuid.optional() }).strict();

export const recordSignal = z.object({
  ...idem,
  source_slug: slugLike,
  kind: z.string().regex(/^[a-z][a-z0-9_]{0,59}$/),
  signal_key: text(300),
  occurred_on: isoDate,
  window_days: z.number().int().min(1).max(400).optional(),
  market: market.optional(),
  dims: z.record(z.string(), z.unknown()).optional(),
  value: z.number().finite(),
  distinct_users: z.number().int().min(0).optional(),
  user_derived: z.boolean().optional(),
  run_id: uuid.optional(),
}).strict();

export const upsertDemandObject = z.object({
  ...idem,
  dedupe_key: text(400),
  intent: text(200),
  audience: slugLike.optional(),
  geography: z.string().max(80).optional(),
  lifecycle_stage: z.enum(LIFECYCLE).optional(),
  related_entity_type: z.enum(["none", "opportunity", "provider", "programme", "skill", "course", "country", "field"]).optional(),
  related_entity_id: text(200).optional(),
  market: market.optional(),
}).strict();

export const recordObservation = z.object({
  ...idem,
  demand_object_id: uuid,
  signal_id: uuid.optional(),
  source_slug: slugLike.optional(),
  obs_key: text(300),
  metric: z.enum(METRICS),
  value: z.number().finite().min(0),
  distinct_users: z.number().int().min(0).optional(),
  observed_on: isoDate,
  evidence: z.record(z.string(), z.unknown()).optional(),
}).strict().refine((b) => b.signal_id || b.source_slug, { message: "signal_id or source_slug required" });

export const scoreDemandObject = z.object({ ...idem, demand_object_id: uuid, as_of: isoDate.optional() }).strict();

export const recordDecision = z.object({
  ...idem,
  run_id: uuid.optional(),
  kind: z.enum(["create_content", "update_content", "distribute", "pause", "experiment", "outreach", "hold", "no_action", "other"]),
  subject_type: z.enum(["demand_object", "content_asset", "content_version", "channel", "partner", "experiment", "market_cell", "other"]),
  subject_id: text(200).optional(),
  summary: text(500),
  rationale: text(4000),
  outcome: z.record(z.string(), z.unknown()).optional(),
  observation_ids: z.array(uuid).max(200).optional(),
  signal_ids: z.array(uuid).max(200).optional(),
  no_evidence_reason: text(500).optional(),
}).strict();

export const explainDecision = z.object({ decision_id: uuid }).strict();

export const createContentAsset = z.object({
  ...idem,
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{0,119}$/),
  kind: z.enum(["guide", "explainer", "checklist", "post", "newsletter", "landing", "tool_page", "other"]),
  title: text(200),
  audience: slugLike.optional(),
  locale: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/).optional(),
  demand_object_id: uuid.optional(),
  decision_id: uuid.optional(),
}).strict();

const contentSource = z.object({
  source_type: z.enum(["opportunity_cycle", "official_url", "growth_signal", "internal_page", "other"]),
  ref: text(500),
  url: z.string().url().regex(/^https:\/\//).max(500).optional(),
  note: text(500).optional(),
}).strict();

export const createContentVersion = z.object({
  ...idem,
  asset_id: uuid,
  title: text(200),
  summary: text(1000).optional(),
  body: text(200_000),
  sources: z.array(contentSource).max(50).optional(),
}).strict();

export const approveContentVersion = z.object({ ...idem, version_id: uuid, approved_by: text(120) }).strict();

export const recordInternalLink = z.object({
  ...idem,
  from_asset_id: uuid,
  to_path: z.string().regex(/^\/[A-Za-z0-9/_\-.#?=&%]*$/).max(300),
  anchor_text: text(200),
  rel_kind: z.enum(["related", "source", "next_step", "tool"]).optional(),
}).strict();

export const CHANNELS = ["web", "x", "linkedin", "whatsapp", "telegram", "email_newsletter", "partner", "other"] as const;
export const enqueueDistributionJob = z.object({
  ...idem,
  content_version_id: uuid,
  channel: z.enum(CHANNELS),
  scheduled_for: z.string().datetime().optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
  decision_id: uuid.optional(),
}).strict();

export const nextDistributionJobs = z.object({ limit: z.number().int().min(1).max(100).optional() }).strict();

export const recordDistributionResult = z.object({
  ...idem,
  job_id: uuid,
  outcome: z.enum(["sent", "failed", "metrics"]),
  external_ref: text(300).optional(),
  metrics: z.record(z.string(), z.unknown()).optional(),
  error: text(1000).optional(),
}).strict();

export const upsertPartner = z.object({
  ...idem,
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/),
  name: text(200),
  kind: z.enum(["university", "ngo", "community", "media", "employer", "creator", "other"]),
  status: z.enum(["prospect", "contacted", "active", "declined", "paused"]).optional(),
  public_url: z.string().url().regex(/^https:\/\//).max(300).optional(),
  notes: text(2000).optional(),
}).strict();

export const recordOutreach = z.object({
  ...idem,
  partner_slug: z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/),
  outreach_key: text(120),
  channel: z.enum(["email", "dm", "form", "call", "meeting", "other"]),
  status: z.enum(["planned", "sent", "replied", "agreed", "declined", "no_response"]).optional(),
  decision_id: uuid.optional(),
  summary: text(2000).optional(),
  sent_at: z.string().datetime().optional(),
  replied_at: z.string().datetime().optional(),
}).strict();

export const recordHypothesis = z.object({
  ...idem,
  hyp_key: text(120),
  statement: text(1000),
  demand_object_id: uuid.optional(),
  decision_id: uuid.optional(),
  status: z.enum(["open", "supported", "refuted", "inconclusive", "retired"]).optional(),
}).strict();

export const recordExperiment = z.object({
  ...idem,
  exp_key: text(120),
  hypothesis_id: uuid,
  name: text(200),
  variants: z.array(text(80)).min(2).max(8),
  primary_metric: text(80),
  min_sample: z.number().int().min(1).max(10_000_000).optional(),
  status: z.enum(["planned", "running", "stopped", "completed"]).optional(),
  started_at: z.string().datetime().optional(),
  ended_at: z.string().datetime().optional(),
}).strict();

export const recordExperimentOutcome = z.object({
  ...idem,
  experiment_id: uuid,
  variant: text(80),
  metric: text(80),
  sample_size: z.number().int().min(0),
  metric_value: z.number().finite(),
  observed_on: isoDate,
  result: z.enum(["supports", "refutes", "inconclusive"]),
}).strict();

export const recordReferralEvent = z.object({
  ...idem,
  day: isoDate,
  kind: z.enum(["link_visit", "signup", "confirmed", "rejected"]),
  channel: z.string().regex(/^[a-z0-9_]{1,40}$/).optional(),
  campaign: z.string().regex(/^[a-z0-9_-]{0,60}$/).optional(),
  event_count: z.number().int().min(0),
  distinct_referrers: z.number().int().min(0),
}).strict();

export const listSignals = z.object({
  kinds: z.array(z.string().regex(/^[a-z][a-z0-9_]{0,59}$/)).max(30).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  limit: z.number().int().min(1).max(5000).optional(),
}).strict();
export const listDemandObjects = z.object({ status: z.enum(["active", "dormant", "retired"]).optional(), limit: z.number().int().min(1).max(500).optional() }).strict();
export const listObservations = z.object({ demand_object_id: uuid, limit: z.number().int().min(1).max(2000).optional() }).strict();
export const demandReportBody = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  assets: z.array(z.object({ slug: z.string().max(120), path: z.string().max(300), updatedOn: isoDate }).strict()).max(500).optional(),
}).strict();
