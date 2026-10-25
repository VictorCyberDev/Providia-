/**
 * The experiment definition and its PRE-REGISTRATION rules (M28).
 *
 * An experiment cannot start unless the definition already holds a hypothesis with a predicted direction and a minimum
 * worthwhile effect, one binary primary metric, at least one guardrail, a minimum sample size per variant and a minimum
 * duration, on an allow-listed surface, with every variant declaring accessibility, privacy and truth metadata. There is no
 * "we will decide the hypothesis later": `validateDefinition` returns issues and `assertStartable` throws on any of them.
 * The same rules are re-checked in SQL (migrations 0080 / 0083) so no caller can bypass them.
 */
import { z } from "zod";
import { BUCKETS } from "./assignment";
import { ALLOWED_SURFACES, checkSurface, scanParamNames, surfaceArea, surfaceMessagesUsers, type ExperimentArea } from "./surfaces";

export const MIN_SAMPLE_PER_VARIANT = 100;
export const MIN_DURATION_DAYS = 7;
export const MAX_VARIANTS = 8;
export const GUARDRAIL_KINDS = ["trust", "source_quality", "accessibility", "privacy", "product_clarity"] as const;
export type GuardrailKind = (typeof GUARDRAIL_KINDS)[number];

const keyRe = /^[a-z0-9][a-z0-9_-]{2,79}$/;
const metricRe = /^[a-z][a-z0-9_]{1,59}$/;
const variantKeyRe = /^[a-z0-9][a-z0-9_-]{0,39}$/;

const variantSchema = z
  .object({
    key: z.string().regex(variantKeyRe),
    label: z.string().trim().min(1).max(120),
    weight: z.number().int().min(1).max(1000),
    isControl: z.boolean().default(false),
    /** Surface ids this variant changes. Every one is checked against the allow and deny lists. Control declares none. */
    touches: z.array(z.string().min(1).max(80)).max(10).default([]),
    /** Free-form variant parameters (copy keys, ordering ids...). Names are scanned against the deny list. */
    params: z.record(z.string(), z.unknown()).default({}),
    /** Accessibility declaration: a variant may not remove focus, labels, keyboard order or contrast. All must be true. */
    a11y: z
      .object({ keepsFocusIndicators: z.boolean(), keepsAccessibleLabels: z.boolean(), keepsKeyboardOrder: z.boolean(), keepsContrast: z.boolean() })
      .strict(),
    privacy: z.object({ collectsNewPersonalData: z.boolean() }).strict(),
    changesTruth: z.boolean(),
  })
  .strict();

const guardrailSchema = z
  .object({
    key: z.string().regex(metricRe),
    kind: z.enum(GUARDRAIL_KINDS),
    /** Binary metric key measured per exposed unit (e.g. "unsubscribed", "reported_content"). */
    metric: z.string().regex(metricRe),
    description: z.string().trim().min(1).max(300),
    /** Pre-registered breach threshold: treatment rate minus control rate, absolute (0.002 = +0.2 percentage points). */
    maxAbsoluteHarm: z.number().gt(0).lte(0.5),
    /** Exposures needed in EACH variant before a breach (or a clean bill) is declared. */
    minExposurePerVariant: z.number().int().min(MIN_SAMPLE_PER_VARIANT),
  })
  .strict();

const metricSchema = z.object({ key: z.string().regex(metricRe), description: z.string().trim().min(1).max(300) }).strict();

export const experimentDefinitionSchema = z
  .object({
    key: z.string().regex(keyRe),
    name: z.string().trim().min(1).max(200),
    hypothesis: z
      .object({
        statement: z.string().trim().min(20).max(1000),
        prediction: z.object({ direction: z.enum(["increase", "decrease"]), minEffect: z.number().gt(0).lte(1) }).strict(),
        demandObjectId: z.string().uuid().optional(),
      })
      .strict(),
    surface: z.string().min(1).max(80),
    unit: z.enum(["anonymous", "user"]),
    layer: z.object({ key: z.string().regex(keyRe), start: z.number().int().min(0).max(BUCKETS - 1), end: z.number().int().min(1).max(BUCKETS) }).strict(),
    salt: z.string().min(8).max(80),
    population: z
      .object({
        countries: z.array(z.string().regex(/^[a-z]{2}$/)).max(60).optional(),
        devices: z.array(z.enum(["mobile", "tablet", "desktop"])).max(3).optional(),
        auth: z.enum(["signed_in", "signed_out", "any"]).optional(),
      })
      .strict()
      .default({}),
    variants: z.array(variantSchema).min(2).max(MAX_VARIANTS),
    primaryMetric: metricSchema,
    secondaryMetrics: z.array(metricSchema).max(5).default([]),
    guardrails: z.array(guardrailSchema).max(10).default([]),
    sample: z
      .object({
        minPerVariant: z.number().int().min(1),
        plannedPerVariant: z.number().int().min(1),
        minDurationDays: z.number().int().min(1),
        maxDurationDays: z.number().int().min(1).max(365),
      })
      .strict(),
    alpha: z
      .object({
        level: z.number().gte(0.001).lte(0.1).default(0.05),
        /** Pre-registered sequential rule. "none" means NO early wins: results are only actionable at the planned sample. */
        spending: z.enum(["none", "obrien_fleming"]).default("none"),
        maxLooks: z.number().int().min(1).max(20).default(1),
      })
      .strict()
      .default({ level: 0.05, spending: "none", maxLooks: 1 }),
    billingOptIn: z.object({ by: z.string().min(1).max(120), reference: z.string().min(1).max(200), at: z.string().min(8).max(40) }).strict().optional(),
  })
  .strict();

export type ExperimentDefinition = z.infer<typeof experimentDefinitionSchema>;
export type VariantDefinition = z.infer<typeof variantSchema>;
export type GuardrailDefinition = z.infer<typeof guardrailSchema>;

export interface DefinitionIssue {
  code:
    | "missing_hypothesis"
    | "missing_primary_metric"
    | "missing_guardrail"
    | "missing_trust_guardrail"
    | "missing_clarity_guardrail"
    | "sample_too_small"
    | "duration_too_short"
    | "bad_sample_plan"
    | "denied_surface"
    | "surface_not_allowed"
    | "billing_opt_in_required"
    | "variant_set"
    | "variant_truth"
    | "variant_privacy"
    | "variant_accessibility"
    | "variant_touches"
    | "layer_range"
    | "metric_collision"
    | "sequential_plan";
  path: string;
  message: string;
}

const issue = (code: DefinitionIssue["code"], path: string, message: string): DefinitionIssue => ({ code, path, message });

/** Semantic checks on an already shape-valid definition. Returns [] when it may be pre-registered. */
export function validateDefinition(def: ExperimentDefinition): DefinitionIssue[] {
  const out: DefinitionIssue[] = [];

  if (def.hypothesis.statement.trim().length < 20) out.push(issue("missing_hypothesis", "hypothesis.statement", "A hypothesis statement is required before an experiment can start."));
  if (!def.primaryMetric.key) out.push(issue("missing_primary_metric", "primaryMetric", "A primary metric is required."));
  if (def.guardrails.length < 1) out.push(issue("missing_guardrail", "guardrails", "At least one guardrail is required."));

  if (def.sample.minPerVariant < MIN_SAMPLE_PER_VARIANT) out.push(issue("sample_too_small", "sample.minPerVariant", `Minimum sample must be at least ${MIN_SAMPLE_PER_VARIANT} per variant.`));
  if (def.sample.plannedPerVariant < def.sample.minPerVariant) out.push(issue("bad_sample_plan", "sample.plannedPerVariant", "Planned sample cannot be below the minimum sample."));
  if (def.sample.minDurationDays < MIN_DURATION_DAYS) out.push(issue("duration_too_short", "sample.minDurationDays", `Minimum duration must be at least ${MIN_DURATION_DAYS} days (one full weekly cycle).`));
  if (def.sample.maxDurationDays < def.sample.minDurationDays) out.push(issue("bad_sample_plan", "sample.maxDurationDays", "Maximum duration cannot be below the minimum duration."));

  // Surface: allow-list, deny-list, billing opt-in.
  const s = checkSurface(def.surface, { billingOptIn: Boolean(def.billingOptIn) });
  if (s) out.push(issue(s.code === "denied" ? "denied_surface" : s.code === "billing_opt_in_required" ? "billing_opt_in_required" : "surface_not_allowed", "surface", s.message));

  // Variants.
  const keys = new Set<string>();
  const controls = def.variants.filter((v) => v.isControl);
  if (controls.length !== 1) out.push(issue("variant_set", "variants", "Exactly one variant must be the control."));
  def.variants.forEach((v, i) => {
    const p = `variants[${i}]`;
    if (keys.has(v.key)) out.push(issue("variant_set", `${p}.key`, `Duplicate variant key "${v.key}".`));
    keys.add(v.key);
    if (v.changesTruth) out.push(issue("variant_truth", `${p}.changesTruth`, `Variant "${v.key}" declares that it changes what is true. Experiments may only change presentation.`));
    if (v.privacy.collectsNewPersonalData) out.push(issue("variant_privacy", `${p}.privacy`, `Variant "${v.key}" would collect new personal data.`));
    for (const issueA of variantAccessibilityProblems(v)) out.push(issue("variant_accessibility", `${p}.a11y`, issueA));
    if (!v.isControl && v.touches.length === 0) out.push(issue("variant_touches", `${p}.touches`, `Variant "${v.key}" must declare which surface it changes.`));
    if (v.isControl && v.touches.length > 0) out.push(issue("variant_touches", `${p}.touches`, "The control changes nothing and must not declare touched surfaces."));
    for (const t of v.touches) {
      const ti = checkSurface(t, { billingOptIn: Boolean(def.billingOptIn) });
      if (ti) out.push(issue(ti.code === "denied" ? "denied_surface" : ti.code === "billing_opt_in_required" ? "billing_opt_in_required" : "surface_not_allowed", `${p}.touches`, ti.message));
    }
    for (const pi of scanParamNames(v.params, `${p}.params`)) out.push(issue("denied_surface", pi.surface, pi.message));
  });

  // Layer range.
  if (def.layer.end <= def.layer.start) out.push(issue("layer_range", "layer", "Layer range end must be greater than start."));

  // Metrics must not collide, or a guardrail could be silently "the primary".
  const names = [def.primaryMetric.key, ...def.secondaryMetrics.map((m) => m.key)];
  if (new Set(names).size !== names.length) out.push(issue("metric_collision", "secondaryMetrics", "Primary and secondary metric keys must be distinct."));

  // Trust guardrail when we message people; clarity guardrail when pricing is presented.
  if (surfaceMessagesUsers(def.surface) && !def.guardrails.some((g) => g.kind === "trust")) {
    out.push(issue("missing_trust_guardrail", "guardrails", "Surfaces that message people need a trust guardrail (complaint, report or unsubscribe rate)."));
  }
  if (def.surface === "pricing.presentation" && !def.guardrails.some((g) => g.kind === "product_clarity")) {
    out.push(issue("missing_clarity_guardrail", "guardrails", "Pricing presentation needs a product-clarity guardrail."));
  }

  // Sequential looks need a registered rule, and a rule needs more than one look.
  if (def.alpha.spending === "none" && def.alpha.maxLooks > 1) out.push(issue("sequential_plan", "alpha", "More than one look requires a pre-registered alpha-spending rule."));
  if (def.alpha.spending !== "none" && def.alpha.maxLooks < 2) out.push(issue("sequential_plan", "alpha.maxLooks", "An alpha-spending rule needs at least two looks."));

  return out;
}

/** Declared accessibility metadata: nothing may be removed. Missing declarations fail at the schema; false values fail here. */
export function variantAccessibilityProblems(v: Pick<VariantDefinition, "key" | "a11y">): string[] {
  const out: string[] = [];
  if (!v.a11y.keepsFocusIndicators) out.push(`Variant "${v.key}" removes focus indicators.`);
  if (!v.a11y.keepsAccessibleLabels) out.push(`Variant "${v.key}" removes accessible labels.`);
  if (!v.a11y.keepsKeyboardOrder) out.push(`Variant "${v.key}" breaks keyboard order.`);
  if (!v.a11y.keepsContrast) out.push(`Variant "${v.key}" reduces contrast.`);
  return out;
}

export class ExperimentRefusal extends Error {
  constructor(readonly issues: DefinitionIssue[]) {
    super(`experiment refused: ${issues.map((i) => i.code).join(", ")}`);
    this.name = "ExperimentRefusal";
  }
}

export type ParseResult = { ok: true; definition: ExperimentDefinition } | { ok: false; issues: DefinitionIssue[] };

/** Shape + semantic validation in one call. Shape errors are mapped to the pre-registration codes where one applies. */
export function parseDefinition(input: unknown): ParseResult {
  const parsed = experimentDefinitionSchema.safeParse(input);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => {
      const path = i.path.join(".");
      const code: DefinitionIssue["code"] = path.startsWith("hypothesis")
        ? "missing_hypothesis"
        : path.startsWith("primaryMetric")
          ? "missing_primary_metric"
          : path.startsWith("guardrails")
            ? "missing_guardrail"
            : path.startsWith("sample")
              ? "bad_sample_plan"
              : /^variants\.\d+\.a11y/.test(path)
                ? "variant_accessibility"
                : /^variants\.\d+\.privacy/.test(path)
                  ? "variant_privacy"
                  : /^variants\.\d+\.changesTruth/.test(path)
                    ? "variant_truth"
                    : "variant_set";
      return issue(code, path || "(root)", i.message);
    });
    return { ok: false, issues: issues.length ? issues : [issue("variant_set", "(root)", "Invalid definition.")] };
  }
  const issues = validateDefinition(parsed.data);
  return issues.length ? { ok: false, issues } : { ok: true, definition: parsed.data };
}

/** The gate called before an experiment may enter `running`. Throws ExperimentRefusal; never starts on a partial definition. */
export function assertStartable(input: unknown): ExperimentDefinition {
  const r = parseDefinition(input);
  if (!r.ok) throw new ExperimentRefusal(r.issues);
  return r.definition;
}

/** Everything the definition declares as a measurable metric key (primary, secondary, guardrail). */
export function declaredMetrics(def: ExperimentDefinition): string[] {
  return [...new Set([def.primaryMetric.key, ...def.secondaryMetrics.map((m) => m.key), ...def.guardrails.map((g) => g.metric)])];
}

/** The experiment's area, derived from its surface (never trusted from input). */
export const definitionArea = (def: Pick<ExperimentDefinition, "surface">): ExperimentArea | null => surfaceArea(def.surface);

export const allowedSurfaceIds = (): string[] => Object.keys(ALLOWED_SURFACES);

/** JSON with sorted keys, used to freeze and hash the pre-registered definition. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const o = value as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`)
    .join(",")}}`;
}
