import { operatorTokenOk } from "./auth";
import { call, GrowthDbError, type GrowthRpc } from "./db";
import { sha256Hex, stableStringify } from "./canonical";
import { VERBS } from "./verbs";

export const MAX_BODY_BYTES = 262_144;
export const RATE_LIMIT_PER_MINUTE = 120;

export interface HandlerDeps {
  rpc: GrowthRpc;
  /** GROWTH_OPERATOR_TOKEN (injected for tests). */
  token: string | undefined;
  now?: () => Date;
  rateLimitPerMinute?: number;
}

const headers = { "Cache-Control": "no-store" };
const json = (body: unknown, status: number, extra: Record<string, string> = {}) => Response.json(body, { status, headers: { ...headers, ...extra } });
const notFound = () => new Response("Not found", { status: 404, headers });

/** growth:<code> raised by the SQL functions -> HTTP status. */
function statusFor(code: string): number {
  if (code === "not_found") return 404;
  if (code === "idempotency_key_reused" || code === "slug_taken" || code === "bad_transition" || code === "run_closed") return 409;
  if (code.startsWith("missing_") || code === "bad_idempotency_key") return 400;
  return 422;
}

async function audit(rpc: GrowthRpc, entry: { verb: string; idem_key: string | null; outcome: string; http_status: number; request_hash: string | null; detail?: Record<string, unknown> }): Promise<boolean> {
  try {
    await call(rpc, "growth_api_audit", { p: { ...entry, detail: entry.detail ?? {} } });
    return true;
  } catch (e) {
    console.error("growth audit failed", e instanceof Error ? e.message : "unknown");
    return false;
  }
}

/**
 * The one entry point of the operator API. Order matters: token (404 on missing/wrong, indistinguishable from a missing route)
 * -> known verb -> method -> size -> rate limit -> zod validation -> idempotency key -> execute -> audit row for every call.
 * Request bodies are never logged or stored in the audit row; only a hash of the canonical body.
 */
export async function handleGrowthRequest(request: Request, verb: string, deps: HandlerDeps): Promise<Response> {
  if (!operatorTokenOk(request.headers.get("authorization"), deps.token)) return notFound();
  const def = Object.prototype.hasOwnProperty.call(VERBS, verb) ? VERBS[verb] : undefined;
  if (!def) return notFound();
  const method = request.method.toUpperCase();
  if (!(method === "POST" || (method === "GET" && def.kind === "read"))) return json({ ok: false, error: "method_not_allowed" }, 405, { Allow: def.kind === "read" ? "GET, POST" : "POST" });

  const rpc = deps.rpc;
  const now = (deps.now ?? (() => new Date()))();

  // Rate limit: counted from the audit log, so it holds across serverless instances.
  try {
    const limit = deps.rateLimitPerMinute ?? RATE_LIMIT_PER_MINUTE;
    const { count } = await call<{ count: number }>(rpc, "growth_api_rate_count", { p: { window_seconds: 60 } });
    if (Number(count) >= limit) {
      await audit(rpc, { verb, idem_key: null, outcome: "rate_limited", http_status: 429, request_hash: null });
      return json({ ok: false, error: "rate_limited" }, 429, { "Retry-After": "30" });
    }
  } catch {
    return json({ ok: false, error: "unavailable" }, 503);
  }

  // Body
  let raw: unknown = {};
  let bodyBytes = 0;
  if (method === "POST") {
    const text = await request.text().catch(() => "");
    bodyBytes = text.length;
    if (bodyBytes > MAX_BODY_BYTES) {
      await audit(rpc, { verb, idem_key: null, outcome: "rejected", http_status: 413, request_hash: null, detail: { reason: "too_large" } });
      return json({ ok: false, error: "too_large" }, 413);
    }
    if (text.trim()) {
      try {
        raw = JSON.parse(text);
      } catch {
        await audit(rpc, { verb, idem_key: null, outcome: "rejected", http_status: 400, request_hash: null, detail: { reason: "invalid_json" } });
        return json({ ok: false, error: "invalid_json" }, 400);
      }
    }
  } else {
    const q: Record<string, unknown> = {};
    for (const [k, v] of new URL(request.url).searchParams) q[k] = /^\d+$/.test(v) && k === "limit" ? Number(v) : v;
    raw = q;
  }
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return json({ ok: false, error: "invalid_body" }, 400);
  const requestHash = sha256Hex(stableStringify(raw));

  const parsed = def.schema.safeParse(raw);
  if (!parsed.success) {
    // Paths and messages only: never echo submitted values.
    const issues = parsed.error.issues.slice(0, 10).map((i) => ({ path: i.path.join("."), message: i.message }));
    await audit(rpc, { verb, idem_key: null, outcome: "rejected", http_status: 400, request_hash: requestHash, detail: { reason: "validation", issues } });
    return json({ ok: false, error: "validation", issues }, 400);
  }
  const body = { ...(parsed.data as Record<string, unknown>) };
  const idemKey = (request.headers.get("idempotency-key") ?? (typeof body.idempotency_key === "string" ? body.idempotency_key : null)) || null;
  delete body.idempotency_key;
  if (def.kind === "write" && (!idemKey || idemKey.length < 8 || idemKey.length > 128)) {
    await audit(rpc, { verb, idem_key: null, outcome: "rejected", http_status: 400, request_hash: requestHash, detail: { reason: "idempotency_key_required" } });
    return json({ ok: false, error: "idempotency_key_required", hint: "send an Idempotency-Key header (8-128 chars)" }, 400);
  }

  try {
    let result: unknown;
    if (def.run) result = await def.run({ rpc, idempotencyKey: idemKey, body, today: now.toISOString().slice(0, 10) });
    else result = await call(rpc, def.rpc!, def.kind === "write" ? { p_key: idemKey, p: body } : { p: body });
    const replayed = Boolean(result && typeof result === "object" && (result as { replayed?: boolean }).replayed);
    const audited = await audit(rpc, { verb, idem_key: idemKey, outcome: replayed ? "replayed" : "ok", http_status: 200, request_hash: requestHash, detail: { bodyBytes } });
    return json({ ok: true, verb, result, ...(audited ? {} : { auditWarning: "audit_write_failed" }) }, 200);
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    const m = /^growth:([a-z_]+)/.exec(message);
    const dbCode = e instanceof GrowthDbError ? e.code : undefined;
    let status = 500;
    let error = "internal_error";
    if (m) {
      error = m[1]!;
      status = statusFor(error);
    } else if (dbCode === "23514" || dbCode === "23503" || dbCode === "23505" || dbCode === "22P02" || dbCode === "22007" || dbCode === "22003") {
      status = 422;
      error = "constraint_violation";
    }
    await audit(rpc, { verb, idem_key: idemKey, outcome: status >= 500 ? "error" : "rejected", http_status: status, request_hash: requestHash, detail: { code: error } });
    if (status >= 500) console.error("growth verb failed", verb, message.slice(0, 200));
    return json({ ok: false, error }, status);
  }
}
