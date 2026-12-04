import type { Opportunity } from "@/data/types";
import { isOpenCatalogueCycle } from "../search/open-inventory";

/**
 * Providia's public MCP server (read-only). Stateless Streamable HTTP over a single POST endpoint.
 *  - Current revision (2026-07-28): no sessions, no initialize; every request carries MCP-Protocol-Version and Mcp-Method headers that
 *    must match the body, else 400 with code -32020. Unknown versions get 400 with the list of supported ones.
 *  - Earlier revisions (2025-03-26 .. 2025-11-25, what current ChatGPT/Claude connectors speak): initialize / tools/list / tools/call, no session id minted.
 *  - GET and DELETE answer 405. Origin, when present, must be on the allowlist (DNS-rebinding guard).
 * Tools are public data only: open opportunity listings and their recorded source status. No account, no private data, no writes.
 */
export const SUPPORTED_VERSIONS = ["2026-07-28", "2025-11-25", "2025-06-18", "2025-03-26"] as const;
export const LEGACY_VERSIONS = new Set(["2025-11-25", "2025-06-18", "2025-03-26"]);
const SERVER_INFO = { name: "providia", title: "Providia opportunities", version: "1.0.0" };

type Json = Record<string, unknown>;
export interface McpHttpRequest { method: string; headers: Record<string, string | undefined>; body: unknown }
export interface McpHttpResponse { status: number; body?: Json; headers?: Record<string, string> }

export const ORIGIN_ALLOW = ["https://providia.app", "https://www.providia.app", "https://chatgpt.com", "https://chat.openai.com", "https://claude.ai", "https://claude.com", "https://modelcontextprotocol.io"];
export const originOk = (origin: string | undefined, extra: readonly string[] = []) => !origin || [...ORIGIN_ALLOW, ...extra].includes(origin);

const rpcErr = (id: unknown, code: number, message: string): Json => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const rpcOk = (id: unknown, result: Json): Json => ({ jsonrpc: "2.0", id, result });
const text = (obj: unknown, isError = false): Json => ({ content: [{ type: "text", text: JSON.stringify(obj) }], isError });

/* ---------------------------------------------------------------- data access (injected so tests need no site data) */
export interface McpData { list(): readonly Opportunity[]; today(): string; site: string }

const brief = (o: Opportunity, site: string) => ({ id: o.id, title: o.title, provider: o.provider, country: o.country, funding: o.funding, levels: o.levels, deadline: o.deadline, url: `${site}/s/${o.slug}`, officialUrl: o.officialUrl, lastVerified: o.lastVerified, trust: o.trust, sourceStatus: o.verification?.officialSource?.status ?? "unchecked" });
const findOpen = (d: McpData, id: string | undefined) => {
  const today = d.today();
  return d.list().find((o) => o.id === id && isOpenCatalogueCycle(o, today));
};
const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]+/g, " ");

export function searchOpportunities(d: McpData, a: { query?: string; country?: string; level?: string; fundingOnly?: boolean; limit?: number }) {
  const q = norm(a.query ?? "").split(/\s+/).filter(Boolean);
  const limit = Math.max(1, Math.min(20, Math.round(a.limit ?? 10)));
  const today = d.today();
  const rows = d.list().filter((o) => isOpenCatalogueCycle(o, today)).map((o) => {
    const hay = norm(`${o.title} ${o.provider} ${o.summary} ${o.fields.join(" ")} ${o.type ?? ""}`);
    return { o, score: q.length ? q.filter((t) => hay.includes(t)).length / q.length : 1 };
  }).filter(({ o, score }) => score > 0 && (!a.country || o.country === a.country.toUpperCase() || (Array.isArray(o.eligibility.countries) && o.eligibility.countries.includes(a.country.toUpperCase())) || o.eligibility.countries === "any") && (!a.level || (o.levels as string[]).includes(a.level)) && (!a.fundingOnly || String(o.funding).toLowerCase().includes("full")));
  rows.sort((x, y) => y.score - x.score || x.o.deadline.localeCompare(y.o.deadline));
  return rows.slice(0, limit).map(({ o }) => brief(o, d.site));
}

export function eligibility(d: McpData, a: { id: string; nationality: string; level?: string }) {
  const o = findOpen(d, a.id);
  if (!o) return { found: false as const };
  const nat = (a.nationality ?? "").toUpperCase();
  const c = o.eligibility.countries;
  const country = c === "any" ? "yes" : Array.isArray(c) && c.includes(nat) ? "yes" : Array.isArray(c) ? "no" : "unknown";
  const level = !a.level ? "unknown" : (o.levels as string[]).includes(a.level) ? "yes" : "no";
  const verdict = country === "no" || level === "no" ? "not_eligible_on_listed_rules" : country === "yes" && level !== "unknown" ? "meets_listed_rules" : "unclear";
  return { found: true as const, id: o.id, verdict, nationalityMatches: country, levelMatches: level, note: o.eligibility.note ?? null,
    trust: o.trust, sourceStatus: o.verification?.officialSource?.status ?? "unchecked",
    caveat: "Based only on the listed countries and levels, not an admission decision. The source status may be unconfirmed; confirm every rule with the provider.",
    officialUrl: o.officialUrl, lastVerified: o.lastVerified };
}

/* ---------------------------------------------------------------- tools */
const obj = (properties: Json, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
export const TOOLS = [
  { name: "search", title: "Search opportunities", description: "Search open listings. Results retain id/title/url and also include trust, sourceStatus, lastVerified and an explicit source warning. Confirm requirements with the official provider.", inputSchema: obj({ query: { type: "string" } }, ["query"]), annotations: { readOnlyHint: true } },
  { name: "fetch", title: "Fetch an opportunity", description: "Full public details of one opportunity by id, including requirements and sources.", inputSchema: obj({ id: { type: "string" } }, ["id"]), annotations: { readOnlyHint: true } },
  { name: "search_opportunities", title: "Search with filters", description: "Search open opportunities with optional country (open to this nationality or hosted there), study level and full-funding filters.", inputSchema: obj({ query: { type: "string" }, country: { type: "string", description: "ISO 3166-1 alpha-2" }, level: { type: "string" }, fundingOnly: { type: "boolean" }, limit: { type: "integer" } }), annotations: { readOnlyHint: true } },
  { name: "get_opportunity", title: "Get opportunity", description: "Details of one opportunity by id.", inputSchema: obj({ id: { type: "string" } }, ["id"]), annotations: { readOnlyHint: true } },
  { name: "find_deadlines", title: "Upcoming deadlines", description: "Open opportunities closing within a number of days, soonest first.", inputSchema: obj({ withinDays: { type: "integer" }, country: { type: "string" } }), annotations: { readOnlyHint: true } },
  { name: "check_eligibility", title: "Check listed eligibility", description: "Compare a nationality (and optional study level) with the countries and levels listed for an opportunity. Not a decision.", inputSchema: obj({ id: { type: "string" }, nationality: { type: "string", description: "ISO 3166-1 alpha-2" }, level: { type: "string" } }, ["id", "nationality"]), annotations: { readOnlyHint: true } },
  { name: "get_provenance", title: "Where this came from", description: "Captured source links, source-confirmation status, and last recorded check. Links alone do not prove verification.", inputSchema: obj({ id: { type: "string" } }, ["id"]), annotations: { readOnlyHint: true } },
] as const;

const str = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : undefined);
export function callTool(d: McpData, name: string, a: Json): { result: Json; ok: boolean } {
  const need = (k: string) => str(a[k]);
  switch (name) {
    case "search": {
      const hits = searchOpportunities(d, { query: need("query"), limit: 10 });
      // Preserve the legacy ChatGPT search contract (id/title/url), with
      // additive provenance fields that older consumers may ignore.
      return { ok: true, result: text({ results: hits.map((h) => ({
        id: h.id, title: h.title, url: h.url,
        trust: h.trust, sourceStatus: h.sourceStatus, lastVerified: h.lastVerified,
        verificationNote: h.sourceStatus === "confirmed" && h.trust === "verified"
          ? "Editorial source check recorded; verify current provider details before applying."
          : "Source not currently confirmed; verify the provider and application cycle.",
      })) }) };
    }
    case "fetch":
    case "get_opportunity": {
      const o = findOpen(d, need("id"));
      if (!o) return { ok: false, result: text({ error: "not_found" }, true) };
      const body = { ...brief(o, d.site), summary: o.summary, amountText: o.amountText, opens: o.opens ?? null, deadlineNote: o.deadlineNote ?? null, fields: o.fields, eligibility: o.eligibility, requirements: o.requirements.map((r) => r), sources: o.sources ?? [o.officialUrl] };
      return { ok: true, result: text(name === "fetch" ? { id: o.id, title: o.title, text: `${o.summary}\n\nProvider: ${o.provider}\nFunding: ${o.amountText}\nDeadline: ${o.deadline}\nRecorded source: ${o.officialUrl}\nSource confirmation: ${o.verification?.officialSource?.status ?? "unchecked"}; trust: ${o.trust}. Confirm the current official conditions before applying.`, url: body.url, metadata: body } : body) };
    }
    case "search_opportunities":
      return { ok: true, result: text({ results: searchOpportunities(d, { query: str(a.query), country: str(a.country, 2), level: str(a.level, 30), fundingOnly: a.fundingOnly === true, limit: typeof a.limit === "number" ? a.limit : 10 }) }) };
    case "find_deadlines": {
      const within = Math.max(1, Math.min(365, Math.round(typeof a.withinDays === "number" ? a.withinDays : 30)));
      const today = d.today();
      const end = new Date(Date.parse(`${today}T00:00:00Z`) + within * 86_400_000).toISOString().slice(0, 10);
      const c = str(a.country, 2)?.toUpperCase();
      const rows = d.list().filter((o) => isOpenCatalogueCycle(o, today) && o.deadline <= end && (!c || o.country === c || o.eligibility.countries === "any" || (Array.isArray(o.eligibility.countries) && o.eligibility.countries.includes(c)))).sort((x, y) => x.deadline.localeCompare(y.deadline)).slice(0, 25).map((o) => brief(o, d.site));
      return { ok: true, result: text({ withinDays: within, results: rows }) };
    }
    case "check_eligibility": {
      const r = eligibility(d, { id: need("id") ?? "", nationality: need("nationality") ?? "", level: str(a.level, 30) });
      return r.found ? { ok: true, result: text(r) } : { ok: false, result: text({ error: "not_found" }, true) };
    }
    case "get_provenance": {
      const o = findOpen(d, need("id"));
      if (!o) return { ok: false, result: text({ error: "not_found" }, true) };
      return { ok: true, result: text({ id: o.id, officialUrl: o.officialUrl, sources: o.sources ?? [o.officialUrl], lastVerified: o.lastVerified, trust: o.trust, sourceStatus: o.verification?.officialSource?.status ?? "unchecked" }) };
    }
    default:
      return { ok: false, result: text({ error: "unknown_tool" }, true) };
  }
}

/* ---------------------------------------------------------------- protocol */
const header = (h: Record<string, string | undefined>, k: string) => h[k.toLowerCase()];

export function handleMcp(req: McpHttpRequest, d: McpData, log: (e: { tool: string | null; ok: boolean; platform: string }) => void = () => {}): McpHttpResponse {
  if (req.method !== "POST") return { status: 405, headers: { Allow: "POST" } };
  const origin = header(req.headers, "origin");
  if (!originOk(origin)) return { status: 403, body: rpcErr(null, -32000, "Origin not allowed") };
  const b = req.body as Json | null;
  if (!b || Array.isArray(b) || b.jsonrpc !== "2.0" || typeof b.method !== "string") return { status: 400, body: rpcErr(null, -32600, "Send a single JSON-RPC 2.0 request or notification") };
  const id = b.id;
  const method = b.method;
  const params = (b.params ?? {}) as Json;
  const meta = (params._meta ?? {}) as Json;
  const hv = header(req.headers, "mcp-protocol-version");
  const bodyVersion = typeof meta["io.modelcontextprotocol/protocolVersion"] === "string" ? (meta["io.modelcontextprotocol/protocolVersion"] as string) : undefined;
  const version = hv ?? bodyVersion ?? "2025-03-26"; // a request with no header is treated as the earliest revision
  if (!(SUPPORTED_VERSIONS as readonly string[]).includes(version)) return { status: 400, body: { jsonrpc: "2.0", id: id ?? null, error: { code: -32602, message: "Unsupported protocol version", data: { supported: SUPPORTED_VERSIONS } } } };
  const modern = version === "2026-07-28";
  if (modern) {
    const mm = header(req.headers, "mcp-method");
    const name = typeof params.name === "string" ? params.name : typeof params.uri === "string" ? params.uri : undefined;
    const mn = header(req.headers, "mcp-name");
    if (mm !== method || (bodyVersion && bodyVersion !== hv) || ((method === "tools/call" || method === "resources/read" || method === "prompts/get") && mn !== name)) return { status: 400, body: rpcErr(id, -32020, "Header mismatch: Mcp-Method, Mcp-Name and MCP-Protocol-Version must match the request body") };
  }
  const platform = /chatgpt|openai/i.test(origin ?? header(req.headers, "user-agent") ?? "") ? "chatgpt" : /claude|anthropic/i.test(origin ?? header(req.headers, "user-agent") ?? "") ? "claude" : "other";
  if (id === undefined) return { status: 202 }; // a notification: accepted, no body

  switch (method) {
    case "initialize": {
      // Earlier revisions only. No session id is minted: this server keeps no per-client state.
      const wanted = typeof params.protocolVersion === "string" && (SUPPORTED_VERSIONS as readonly string[]).includes(params.protocolVersion) && LEGACY_VERSIONS.has(params.protocolVersion) ? params.protocolVersion : "2025-06-18";
      return { status: 200, body: rpcOk(id, { protocolVersion: wanted, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: "Read-only open opportunity listings. Source status is shown per record; unverified records are not endorsed. Confirm rules with the official provider." }) };
    }
    case "ping":
      return { status: 200, body: rpcOk(id, {}) };
    case "tools/list":
      return { status: 200, body: rpcOk(id, { tools: TOOLS as unknown as Json[] }) };
    case "tools/call": {
      const name = typeof params.name === "string" ? params.name : "";
      const r = callTool(d, name, (params.arguments ?? {}) as Json);
      log({ tool: TOOLS.some((t) => t.name === name) ? name : null, ok: r.ok, platform });
      return { status: 200, body: rpcOk(id, r.result) };
    }
    default:
      return { status: modern ? 404 : 200, body: rpcErr(id, -32601, "Method not found") };
  }
}
