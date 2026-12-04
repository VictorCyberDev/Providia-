import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { handleMcp, originOk, TOOLS, type McpData } from "../../src/lib/mcp/server";
import type { Opportunity } from "../../src/data/types";

const opp = (o: Partial<Opportunity>): Opportunity => ({ id: "a", slug: "a", title: "Alpha Engineering Scholarship", shortTitle: "Alpha", summary: "Fully funded engineering study", provider: "Alpha Foundation", trust: "verified", country: "GB", continent: "europe", levels: ["postgraduate"], fields: ["engineering"], funding: "full", amountText: "Full tuition", deadline: "2026-12-01", badges: [], eligibility: { countries: ["GH", "KE"] }, requirements: [], officialUrl: "https://alpha.example/apply", lastVerified: "2026-10-20", scamSignals: [], sources: ["https://alpha.example/apply"], ...o } as Opportunity);
const LIST = [opp({}), opp({ id: "b", slug: "b", title: "Beta Open Fellowship", summary: "Open health fellowship", fields: ["medicine"], eligibility: { countries: "any" }, deadline: "2026-11-05", funding: "partial", levels: ["undergraduate"] }), opp({ id: "c", slug: "c", title: "Closed Award", deadline: "2026-01-01" }), opp({ id: "w", slug: "w", title: "Fake Scholarship", trust: "warning", deadline: "2027-01-01" })];
const data: McpData = { list: () => LIST, today: () => "2026-10-30", site: "https://providia.app" };
const call = (body: unknown, headers: Record<string, string> = {}, method = "POST") => handleMcp({ method, headers, body }, data);
const rpc = (method: string, params: unknown = {}, id: number | undefined = 1) => ({ jsonrpc: "2.0", id, method, params });
const parse = (r: { body?: unknown }) => JSON.parse(((r.body as { result: { content: Array<{ text: string }> } }).result).content[0]!.text);

test("the public MCP route uses the same runtime catalogue as production Explore", () => {
  const route = readFileSync("src/app/api/mcp/route.ts", "utf8");
  expect(route).toContain('getRuntimeOpportunities');
  expect(route).toContain('from "@/data/runtime"');
  expect(route).not.toMatch(/\bgetOpportunities\b/);
});

test.describe("MCP protocol", () => {
  test("earlier-revision handshake works with no session id, and tools list includes the ChatGPT-convention search and fetch", () => {
    const init = call(rpc("initialize", { protocolVersion: "2025-06-18" }));
    expect(init.status).toBe(200);
    expect((init.body as { result: { protocolVersion: string } }).result.protocolVersion).toBe("2025-06-18");
    expect(init.headers?.["Mcp-Session-Id"]).toBeUndefined();
    expect(call({ jsonrpc: "2.0", method: "notifications/initialized", params: {} }).status).toBe(202);
    const list = call(rpc("tools/list"), { "mcp-protocol-version": "2025-06-18" });
    const names = (list.body as { result: { tools: Array<{ name: string }> } }).result.tools.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["search", "fetch", "search_opportunities", "get_opportunity", "find_deadlines", "check_eligibility", "get_provenance"]));
    expect(TOOLS.every((t) => (t.annotations as { readOnlyHint: boolean }).readOnlyHint)).toBe(true);
  });
  test("current revision: header and body must agree, else 400 with -32020; unknown versions list what is supported", () => {
    const ok = call(rpc("tools/call", { name: "search", arguments: { query: "engineering" }, _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28" } }), { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/call", "mcp-name": "search" });
    expect(ok.status).toBe(200);
    const bad = call(rpc("tools/call", { name: "search", arguments: {} }), { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/list", "mcp-name": "search" });
    expect(bad.status).toBe(400);
    expect((bad.body as { error: { code: number } }).error.code).toBe(-32020);
    const wrongName = call(rpc("tools/call", { name: "search", arguments: {} }), { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/call", "mcp-name": "fetch" });
    expect(wrongName.status).toBe(400);
    const unknown = call(rpc("tools/list"), { "mcp-protocol-version": "2031-01-01" });
    expect(unknown.status).toBe(400);
    expect((unknown.body as { error: { data: { supported: string[] } } }).error.data.supported).toContain("2026-07-28");
    expect(call(rpc("nope"), { "mcp-protocol-version": "2026-07-28", "mcp-method": "nope" }).status).toBe(404);
  });
  test("GET/DELETE are 405; bad bodies are 400; a foreign Origin is 403", () => {
    expect(call(null, {}, "GET").status).toBe(405);
    expect(call(null, {}, "DELETE").status).toBe(405);
    expect(call([rpc("tools/list")]).status).toBe(400);
    expect(call({ hello: 1 }).status).toBe(400);
    expect(call(rpc("tools/list"), { origin: "https://evil.example" }).status).toBe(403);
    expect(call(rpc("tools/list"), { origin: "https://claude.ai" }).status).toBe(200);
    expect(originOk(undefined)).toBe(true);
  });
});

test.describe("MCP tools", () => {
  const tool = (name: string, args: unknown) => call(rpc("tools/call", { name, arguments: args }), { "mcp-protocol-version": "2025-06-18" });
  test("search returns only open, non-warning listings; an empty query lists them by deadline", () => {
    const r = parse(tool("search", { query: "engineering" }));
    expect(r.results.map((x: { id: string }) => x.id)).toEqual(["a"]);
    expect(r.results[0]).toMatchObject({ id: "a", title: "Alpha Engineering Scholarship", url: "https://providia.app/s/a", trust: "verified", sourceStatus: "unchecked", lastVerified: "2026-10-20" });
    expect(r.results[0].verificationNote).toMatch(/Source not currently confirmed/);
    const all = parse(tool("search_opportunities", {}));
    expect(all.results.map((x: { id: string }) => x.id)).toEqual(["b", "a"]);
    expect(JSON.stringify(all)).not.toMatch(/Fake Scholarship|Closed Award/);
  });
  test("MCP reports an unconfirmed source honestly in search and provenance", () => {
    const alt: McpData = { list: () => [opp({ trust: "unverified", verification: undefined })], today: () => "2026-10-30", site: "https://providia.app" };
    const s = handleMcp({ method: "POST", headers: {}, body: rpc("tools/call", { name: "search_opportunities", arguments: {} }) }, alt);
    expect(parse(s).results[0]).toMatchObject({ trust: "unverified", sourceStatus: "unchecked" });
    const p = handleMcp({ method: "POST", headers: {}, body: rpc("tools/call", { name: "get_provenance", arguments: { id: "a" } }) }, alt);
    expect(parse(p)).toMatchObject({ trust: "unverified", sourceStatus: "unchecked" });
    const shorthand = handleMcp({ method: "POST", headers: {}, body: rpc("tools/call", { name: "search", arguments: { query: "engineering" } }) }, alt);
    const result = parse(shorthand).results[0];
    expect(result).toMatchObject({ id: "a", title: "Alpha Engineering Scholarship", url: "https://providia.app/s/a", trust: "unverified", sourceStatus: "unchecked" });
    expect(result.verificationNote).toMatch(/not currently confirmed/);
  });

  test("legacy and modern MCP clients both receive additive trust without losing search keys", () => {
    const legacy = call(rpc("tools/call", { name: "search", arguments: { query: "engineering" } }), { "mcp-protocol-version": "2025-03-26" });
    const modern = call(rpc("tools/call", {
      name: "search", arguments: { query: "engineering" },
      _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28" },
    }), {
      "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/call", "mcp-name": "search",
    });
    expect(legacy.status).toBe(200);
    expect(modern.status).toBe(200);
    for (const result of [legacy, modern]) {
      const listing = parse(result).results[0];
      expect(Object.keys(listing)).toEqual(expect.arrayContaining(["id", "title", "url", "trust", "sourceStatus", "verificationNote"]));
      expect(listing.url).toBe("https://providia.app/s/a");
    }
  });

  test("filters: country (nationality or host), level, full funding, limit", () => {
    expect(parse(tool("search_opportunities", { country: "GH" })).results.map((x: { id: string }) => x.id).sort()).toEqual(["a", "b"]);
    expect(parse(tool("search_opportunities", { country: "FR" })).results.map((x: { id: string }) => x.id)).toEqual(["b"]);
    expect(parse(tool("search_opportunities", { level: "undergraduate" })).results.map((x: { id: string }) => x.id)).toEqual(["b"]);
    expect(parse(tool("search_opportunities", { fundingOnly: true })).results.map((x: { id: string }) => x.id)).toEqual(["a"]);
    expect(parse(tool("search_opportunities", { limit: 1 })).results).toHaveLength(1);
  });
  test("fetch, provenance and deadlines", () => {
    const full = parse(tool("fetch", { id: "a" }));
    expect(full.metadata.officialUrl).toBe("https://alpha.example/apply");
    expect(full.metadata).toMatchObject({ trust: "verified", sourceStatus: "unchecked" });
    expect(full.text).toContain("Source confirmation: unchecked");
    expect(parse(tool("get_provenance", { id: "a" }))).toMatchObject({ lastVerified: "2026-10-20", sources: ["https://alpha.example/apply"], trust: "verified", sourceStatus: "unchecked" });
    expect(parse(tool("check_eligibility", { id: "a", nationality: "GH", level: "postgraduate" })))
      .toMatchObject({ sourceStatus: "unchecked", trust: "verified" });
    expect(parse(tool("find_deadlines", { withinDays: 10 })).results.map((x: { id: string }) => x.id)).toEqual(["b"]);
    const missing = tool("fetch", { id: "zzz" });
    expect((missing.body as { result: { isError: boolean } }).result.isError).toBe(true);
  });
  test("eligibility compares listed rules only and says it is not a decision", () => {
    expect(parse(tool("check_eligibility", { id: "a", nationality: "gh", level: "postgraduate" }))).toMatchObject({ verdict: "meets_listed_rules", nationalityMatches: "yes", levelMatches: "yes" });
    expect(parse(tool("check_eligibility", { id: "a", nationality: "US" }))).toMatchObject({ verdict: "not_eligible_on_listed_rules" });
    const r = parse(tool("check_eligibility", { id: "a", nationality: "GH" }));
    expect(r.verdict).toBe("unclear");
    expect(r.caveat).toMatch(/not an admission decision/i);
  });
  test("unknown tools and malformed arguments fail safely and analytics records only the tool name, outcome and platform", () => {
    const seen: unknown[] = [];
    const r = handleMcp({ method: "POST", headers: { origin: "https://chatgpt.com" }, body: rpc("tools/call", { name: "search", arguments: { query: "secret student essay text" } }) }, data, (e) => seen.push(e));
    expect(r.status).toBe(200);
    expect(seen).toEqual([{ tool: "search", ok: true, platform: "chatgpt" }]);
    expect(JSON.stringify(seen)).not.toMatch(/secret/);
    const bad = handleMcp({ method: "POST", headers: {}, body: rpc("tools/call", { name: "drop_tables", arguments: {} }) }, data, (e) => seen.push(e));
    expect((bad.body as { result: { isError: boolean } }).result.isError).toBe(true);
    expect(seen[1]).toEqual({ tool: null, ok: false, platform: "other" });
    expect(parse(tool("search", { query: 12345 })).results).toBeDefined();
  });
});

test("all public MCP tools enforce the same open-cycle window and warning gate", () => {
  const rows = [
    opp({ id: "open", opens: "2026-10-30", deadline: "2026-10-30" }),
    opp({ id: "future", opens: "2026-10-31", deadline: "2026-12-01" }),
    opp({ id: "expired", deadline: "2026-10-29" }),
    opp({ id: "warning", trust: "warning" }),
    opp({ id: "date-unknown", deadline: "" }),
    opp({ id: "invalid-day", deadline: "2026-11-31" }),
    opp({ id: "invalid-opening", opens: "2026-09-31" }),
  ];
  const input = { ...data, list: () => rows };
  for (const modern of [false, true]) {
    const tool = (name: string, args: unknown) => handleMcp({
      method: "POST",
      headers: modern ? { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/call", "mcp-name": name } : {},
      body: rpc("tools/call", { name, arguments: args }),
    }, input);
    for (const name of ["search", "search_opportunities", "find_deadlines"]) {
      expect(parse(tool(name, { query: "engineering" })).results.map((r: { id: string }) => r.id)).toEqual(["open"]);
    }
    for (const name of ["fetch", "get_opportunity", "get_provenance", "check_eligibility"]) {
      const args = { nationality: "GH", level: "postgraduate" };
      expect(parse(tool(name, { ...args, id: "open" })).id).toBe("open");
      for (const o of rows.slice(1)) {
        const response = tool(name, { ...args, id: o.id });
        expect((response.body as { result: { isError: boolean } }).result.isError).toBe(true);
        expect(parse(response)).toEqual({ error: "not_found" });
      }
    }
  }
});
