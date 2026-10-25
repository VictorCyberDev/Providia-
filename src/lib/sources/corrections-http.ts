import { clientIp } from "@/lib/trial";
import { createWindowLimiter, LIMITS, parseCorrection, receiveCorrection, type CorrectionStore, type IntakeResult } from "./corrections";

/**
 * Request layer of the public correction intake: body size cap, JSON or plain form post, response shape. Public by design, so:
 * strict validation (corrections.ts), a per-client burst limit here, a per-provider cap in the database, no identifier of the
 * stored record in any response, and every echoed string HTML-escaped.
 */

export const MAX_BODY = 8_192;
const headers = { "Cache-Control": "no-store" };
const FIELDS = ["provider", "cycle", "fact", "claimed", "evidenceUrl", "note", "website"] as const;

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const defaultLimiter = createWindowLimiter(LIMITS.perIpPerHour, 3_600_000);

async function readBody(request: Request): Promise<{ body: unknown; form: boolean } | "too_large" | "bad"> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > MAX_BODY) return "too_large";
  const type = (request.headers.get("content-type") ?? "").toLowerCase();
  try {
    if (type.includes("application/x-www-form-urlencoded") || type.includes("multipart/form-data")) {
      const fd = await request.formData();
      const body: Record<string, string> = {};
      for (const k of FIELDS) {
        const v = fd.get(k);
        if (typeof v === "string" && v.trim() !== "") body[k] = v;
      }
      return { body, form: true };
    }
    const raw = await request.text();
    if (raw.length > MAX_BODY) return "too_large";
    return { body: JSON.parse(raw), form: false };
  } catch {
    return "bad";
  }
}

const page = (title: string, bodyHtml: string, back: string, status: number) =>
  new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title></head><body style="font-family:system-ui,sans-serif;max-width:36rem;margin:3rem auto;padding:0 1rem;line-height:1.5"><h1 style="font-size:1.4rem">${escapeHtml(title)}</h1>${bodyHtml}<p><a href="${escapeHtml(back)}">Back to the page</a></p></body></html>`,
    { status, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } },
  );

function respond(form: boolean, r: IntakeResult, body: unknown): Response {
  if (!form) return Response.json(r.body, { status: r.status, headers: { ...headers, ...(r.headers ?? {}) } });
  const provider = (body as { provider?: unknown } | null)?.provider;
  const back = typeof provider === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(provider) ? `/providers/${provider}` : "/providers";
  if (r.status === 201 || r.status === 200 || r.status === 202) return page("Thank you", "<p>We have received your correction. An editor will look at it. Nothing on the site changes until an editor has checked it against the official page.</p>", back, 200);
  if (r.status === 429) return page("Please try again later", "<p>Too many corrections were sent from here. Try again in a while.</p>", back, 429);
  if (r.status === 400) {
    const items = ((r.body.problems ?? []) as Array<{ field: string; message: string }>).map((p) => `<li>${escapeHtml(p.field)}: ${escapeHtml(p.message)}</li>`).join("");
    return page("Please check the form", `<ul>${items}</ul>`, back, 400);
  }
  return page("We could not record that", "<p>We could not record the correction right now. Please try again later or use the contact page.</p>", back, r.status);
}

export interface HttpDeps {
  limiter?: { allow(key: string): boolean };
  now?: () => number;
}

export async function handleCorrectionRequest(request: Request, makeStore: () => CorrectionStore, deps: HttpDeps = {}): Promise<Response> {
  const read = await readBody(request);
  if (read === "too_large") return Response.json({ ok: false, error: "too_large" }, { status: 413, headers });
  if (read === "bad") return Response.json({ ok: false, error: "invalid" }, { status: 400, headers });
  // Invalid input is answered before any database or client-address work.
  const pre = parseCorrection(read.body);
  if (!pre.ok) return respond(read.form, { status: 400, body: { ok: false, error: "invalid", problems: pre.problems } }, read.body);
  let store: CorrectionStore;
  try {
    store = makeStore();
  } catch {
    return respond(read.form, { status: 503, body: { ok: false, error: "unavailable" } }, read.body);
  }
  const result = await receiveCorrection(read.body, clientIp(request.headers), { store, ipLimiter: deps.limiter ?? defaultLimiter, now: deps.now });
  return respond(read.form, result, read.body);
}
