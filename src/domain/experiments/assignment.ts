/**
 * Deterministic variant assignment (M28). Pure and SSR-safe: no Math.random, no Date, no localStorage, no cookies read here.
 *
 *   bucket   = murmur3_32( "<salt>:<experimentKey>:<subject>" ) mod 10_000
 *   variant  = weighted pick by an INDEPENDENT hash ("var:" namespace), so layer membership never skews the split
 *   layer    = experiments in the same layer own DISJOINT bucket ranges of a layer-wide hash, so a subject is in at most one
 *              of them (mutual exclusion), and a subject's layer bucket does not depend on which experiment is asked about
 *
 * Sticky by construction: the result is a function of (subject, frozen experiment definition) only. The definition's salt,
 * layer range, weights and population are frozen when the experiment starts (migration 0080 trigger), so the same subject
 * gets the same variant on every request, every server, and every render.
 */

export const BUCKETS = 10_000;

/** 32-bit MurmurHash3 over the UTF-8 bytes of a string. Runs identically in Node, the Edge runtime and browsers. */
export function murmur3(input: string, seed = 0): number {
  const bytes = new TextEncoder().encode(input);
  const len = bytes.length;
  let h = seed >>> 0;
  const c1 = 0xcc9e2d51;
  const c2 = 0x1b873593;
  const blocks = len >> 2;
  for (let i = 0; i < blocks; i++) {
    const o = i << 2;
    let k = (bytes[o]! | (bytes[o + 1]! << 8) | (bytes[o + 2]! << 16) | (bytes[o + 3]! << 24)) >>> 0;
    k = Math.imul(k, c1);
    k = ((k << 15) | (k >>> 17)) >>> 0;
    k = Math.imul(k, c2);
    h ^= k;
    h = ((h << 13) | (h >>> 19)) >>> 0;
    h = (Math.imul(h, 5) + 0xe6546b64) >>> 0;
  }
  const tail = blocks << 2;
  let k1 = 0;
  switch (len & 3) {
    case 3:
      k1 ^= bytes[tail + 2]! << 16;
    // falls through
    case 2:
      k1 ^= bytes[tail + 1]! << 8;
    // falls through
    case 1:
      k1 ^= bytes[tail]!;
      k1 = Math.imul(k1, c1);
      k1 = ((k1 << 15) | (k1 >>> 17)) >>> 0;
      k1 = Math.imul(k1, c2);
      h ^= k1;
  }
  h ^= len;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

export type SubjectUnit = "anonymous" | "user";

/** Subject ids are namespaced by unit so an anonymous id can never collide with a user id. */
export const subjectId = (unit: SubjectUnit, id: string): string => `${unit === "user" ? "u" : "a"}:${id}`;

export interface VariantDef {
  key: string;
  /** Integer allocation weight (relative). */
  weight: number;
  isControl?: boolean;
}

export interface Population {
  /** Lower-case ISO country codes. Empty/absent means everyone. */
  countries?: string[];
  devices?: Array<"mobile" | "tablet" | "desktop">;
  /** "signed_in" | "signed_out" | "any" (default any). */
  auth?: "signed_in" | "signed_out" | "any";
}

export interface AssignableExperiment {
  key: string;
  salt: string;
  status: "planned" | "running" | "stopped" | "completed";
  unit: SubjectUnit;
  layer: { key: string; salt?: string; start: number; end: number };
  variants: readonly VariantDef[];
  population?: Population;
}

export interface AssignContext {
  country?: string | null;
  device?: string | null;
  signedIn?: boolean | null;
}

export type AssignReason = "assigned" | "not_running" | "no_subject" | "not_in_layer_range" | "not_in_population" | "unknown_context";

export interface Assignment {
  enrolled: boolean;
  /** Variant key when enrolled; null means "render the default (control) experience and log nothing". */
  variant: string | null;
  reason: AssignReason;
  bucket?: number;
}

export function layerBucket(layerKey: string, layerSalt: string, subject: string): number {
  return murmur3(`layer:${layerSalt}:${layerKey}:${subject}`) % BUCKETS;
}

export function variantBucket(salt: string, experimentKey: string, subject: string): number {
  return murmur3(`var:${salt}:${experimentKey}:${subject}`) % BUCKETS;
}

/** Pick a variant for a uniform bucket in [0, BUCKETS) by integer weights. */
export function pickVariant(variants: readonly VariantDef[], bucket: number): string {
  const total = variants.reduce((s, v) => s + v.weight, 0);
  const point = Math.floor((bucket * total) / BUCKETS);
  let acc = 0;
  for (const v of variants) {
    acc += v.weight;
    if (point < acc) return v.key;
  }
  return variants[variants.length - 1]!.key;
}

/**
 * Population matching never guesses: when the population restricts a dimension and the context for that dimension is
 * unknown, the subject is NOT enrolled (unknown stays unknown) instead of being assumed to match.
 */
export function matchPopulation(pop: Population | undefined, ctx: AssignContext): "match" | "no_match" | "unknown" {
  if (!pop) return "match";
  if (pop.countries && pop.countries.length > 0) {
    if (!ctx.country) return "unknown";
    if (!pop.countries.map((c) => c.toLowerCase()).includes(ctx.country.toLowerCase())) return "no_match";
  }
  if (pop.devices && pop.devices.length > 0) {
    if (!ctx.device) return "unknown";
    if (!(pop.devices as string[]).includes(ctx.device)) return "no_match";
  }
  if (pop.auth && pop.auth !== "any") {
    if (ctx.signedIn === null || ctx.signedIn === undefined) return "unknown";
    if ((pop.auth === "signed_in") !== ctx.signedIn) return "no_match";
  }
  return "match";
}

export function assign(exp: AssignableExperiment, subject: string | null | undefined, ctx: AssignContext = {}): Assignment {
  if (exp.status !== "running") return { enrolled: false, variant: null, reason: "not_running" };
  if (!subject) return { enrolled: false, variant: null, reason: "no_subject" };
  const pop = matchPopulation(exp.population, ctx);
  if (pop === "unknown") return { enrolled: false, variant: null, reason: "unknown_context" };
  if (pop === "no_match") return { enrolled: false, variant: null, reason: "not_in_population" };
  const lb = layerBucket(exp.layer.key, exp.layer.salt ?? exp.layer.key, subject);
  if (lb < exp.layer.start || lb >= exp.layer.end) return { enrolled: false, variant: null, reason: "not_in_layer_range", bucket: lb };
  const bucket = variantBucket(exp.salt, exp.key, subject);
  return { enrolled: true, variant: pickVariant(exp.variants, bucket), reason: "assigned", bucket };
}

export interface LayerRange {
  key: string;
  layerKey: string;
  start: number;
  end: number;
}

/** Two experiments in the same layer must own disjoint ranges. Returns the experiment keys that overlap `candidate`. */
export function overlappingInLayer(candidate: LayerRange, others: readonly LayerRange[]): string[] {
  return others.filter((o) => o.key !== candidate.key && o.layerKey === candidate.layerKey && o.start < candidate.end && candidate.start < o.end).map((o) => o.key);
}

/** Assign one subject against several experiments. Experiments sharing a layer are mutually exclusive via disjoint layer ranges. */
export function assignAll(exps: readonly AssignableExperiment[], subject: string | null | undefined, ctx: AssignContext = {}): Record<string, Assignment> {
  const out: Record<string, Assignment> = {};
  for (const e of exps) out[e.key] = assign(e, subject, ctx);
  return out;
}

/** The deterministic id of an exposure: one per (experiment, subject). Used as the idempotency key of exposure logging. */
export const exposureKey = (experimentKey: string, subject: string): string => `${experimentKey}|${subject}`;
