import { createHash } from "node:crypto";

/** JSON with sorted keys, so equal payloads always serialise (and hash) equally regardless of key order. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(",")}}`;
}

export const sha256Hex = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

/** Deterministic idempotency key (8-128 chars) for a write derived from its content: a retry of the same work reuses it. */
export function deriveIdempotencyKey(prefix: string, payload: unknown): string {
  return `${prefix.slice(0, 40)}:${sha256Hex(stableStringify(payload)).slice(0, 40)}`;
}
