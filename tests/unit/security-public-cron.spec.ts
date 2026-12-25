import { expect, test } from "@playwright/test";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { cronSecretOk } from "../../src/lib/growth/auth";
import * as collectorCron from "../../src/app/api/cron/[job]/route";
import * as growthCron from "../../src/app/api/cron/growth/[job]/route";
import * as authorityCron from "../../src/app/api/cron/authority/[job]/route";
import * as experimentsCron from "../../src/app/api/cron/experiments/[job]/route";
import * as partnersCronAlias from "../../src/app/api/cron/partners/[job]/route";
import * as partnersCron from "../../src/app/api/partners/cron/[job]/route";
import * as indexnowCron from "../../src/app/api/cron/indexnow/route";
import * as indexnow from "../../src/app/api/indexnow/route";
import * as sweep from "../../src/app/api/experiments/sweep/route";

/**
 * Security review PUB-02: every scheduled-job and operator entry point answers 404 to anyone without the secret, for every method, header shape and
 * path variant an anonymous caller can produce, and compares the secret in constant time. Handler-level: the route modules are called directly,
 * with the secret environment variables set, and none of them may reach its database or job code (they would throw without Supabase).
 */
const SECRET = "cron-secret-0123456789-abcdefghijklmnop";
process.env.CRON_SECRET = SECRET;
process.env.GROWTH_OPERATOR_TOKEN = "growth-operator-0123456789-abcdefghijklmnop";

type Handler = (request: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response> | Response;
const routes: Array<{ name: string; mod: Record<string, unknown>; params: Record<string, string>; methods: string[] }> = [
  { name: "/api/cron/[job]", mod: collectorCron, params: { job: "daily" }, methods: ["GET", "POST"] },
  { name: "/api/cron/growth/[job]", mod: growthCron, params: { job: "sense" }, methods: ["GET", "POST"] },
  { name: "/api/cron/authority/[job]", mod: authorityCron, params: { job: "distribute" }, methods: ["GET", "POST"] },
  { name: "/api/cron/experiments/[job]", mod: experimentsCron, params: { job: "sweep" }, methods: ["GET", "POST"] },
  { name: "/api/cron/partners/[job]", mod: partnersCronAlias, params: { job: "evaluate" }, methods: ["GET", "POST"] },
  { name: "/api/partners/cron/[job]", mod: partnersCron, params: { job: "evaluate" }, methods: ["GET", "POST"] },
  { name: "/api/cron/indexnow", mod: indexnowCron, params: {}, methods: ["POST"] },
  { name: "/api/indexnow", mod: indexnow, params: {}, methods: ["POST"] },
  { name: "/api/experiments/sweep", mod: sweep, params: {}, methods: ["GET", "POST"] },
];

const headersets: Array<[string, () => Headers]> = [
  ["no header", () => new Headers()],
  ["empty", () => new Headers({ authorization: "" })],
  ["wrong secret", () => new Headers({ authorization: "Bearer nope" })],
  ["secret without scheme", () => new Headers({ authorization: SECRET })],
  ["lower-case scheme", () => new Headers({ authorization: `bearer ${SECRET}` })],
  ["Basic scheme", () => new Headers({ authorization: `Basic ${SECRET}` })],
  ["double space", () => new Headers({ authorization: `Bearer  ${SECRET}` })],
  ["secret prefix", () => new Headers({ authorization: `Bearer ${SECRET.slice(0, -1)}` })],
  ["secret plus a suffix", () => new Headers({ authorization: `Bearer ${SECRET}x` })],
  ["duplicate header (joined by the runtime)", () => { const h = new Headers(); h.append("authorization", "Bearer wrong"); h.append("authorization", `Bearer ${SECRET}`); return h; }],
  ["secret only in x-forwarded header", () => new Headers({ "x-authorization": `Bearer ${SECRET}`, "x-forwarded-authorization": `Bearer ${SECRET}` })],
  ["secret only in cookie", () => new Headers({ cookie: `authorization=Bearer ${SECRET}` })],
  ["method override header", () => new Headers({ "x-http-method-override": "POST", "x-method-override": "POST" })],
  ["oversized value", () => new Headers({ authorization: `Bearer ${"a".repeat(60_000)}` })],
  ["latin-1 lookalike (the only non-ASCII a header can carry)", () => new Headers({ authorization: "Bearer cron-secret-0123456789-abcdefghijklmnop".replace("e", "\u00e9") })],
  ["growth operator token on a cron route", () => new Headers({ authorization: `Bearer ${process.env.GROWTH_OPERATOR_TOKEN}` })],
];

test.describe("cron and scheduled routes: no secret, no job", () => {
  for (const r of routes) {
    for (const method of r.methods) {
      test(`${r.name} ${method}: 404 for every unauthenticated shape, and the job code is never reached`, async () => {
        const fn = r.mod[method] as Handler | undefined;
        expect(typeof fn, `${r.name} exports ${method}`).toBe("function");
        for (const [label, make] of headersets) {
          const request = new Request(`https://providia.app${r.name.replace("[job]", r.params.job ?? "x")}`, { method, headers: make() });
          const res = await Promise.resolve(fn!(request, { params: Promise.resolve(r.params) })).catch((e: unknown) => {
            throw new Error(`${r.name} ${method} with "${label}" got past the secret check and reached job code: ${e instanceof Error ? e.message : String(e)}`);
          });
          expect(res.status, `${r.name} ${method} with ${label}`).toBe(404);
          expect(await res.text(), label).toBe("Not found");
        }
      });
    }
    test(`${r.name}: the secret in the query string or the body is not accepted`, async () => {
      const method = r.methods.includes("POST") ? "POST" : "GET";
      const fn = r.mod[method] as Handler;
      const url = `https://providia.app${r.name.replace("[job]", r.params.job ?? "x")}`;
      const q = await fn(new Request(`${url}?token=${SECRET}&secret=${SECRET}&authorization=Bearer%20${SECRET}&key=${SECRET}`, { method }), { params: Promise.resolve(r.params) });
      expect(q.status).toBe(404);
      const b = await fn(new Request(url, { method, body: JSON.stringify({ token: SECRET, secret: SECRET }), headers: { "content-type": "application/json" } }), { params: Promise.resolve(r.params) });
      expect(b.status).toBe(404);
    });
  }

  test("an unset CRON_SECRET opens nothing, even for 'Bearer undefined', 'Bearer ' or an empty header", async () => {
    const saved = process.env.CRON_SECRET;
    delete process.env.CRON_SECRET;
    try {
      for (const auth of ["Bearer undefined", "Bearer ", "Bearer", "", "Bearer null"]) {
        expect(cronSecretOk(auth)).toBe(false);
        for (const r of routes) {
          const method = r.methods.includes("POST") ? "POST" : "GET";
          const res = await (r.mod[method] as Handler)(new Request("https://providia.app/x", { method, headers: auth ? { authorization: auth } : {} }), { params: Promise.resolve(r.params) });
          expect(res.status, `${r.name} with '${auth}'`).toBe(404);
        }
      }
    } finally {
      process.env.CRON_SECRET = saved;
    }
  });

  test("unknown job names answer 404 even with the secret, and path-traversal style names are just unknown names", async () => {
    for (const mod of [collectorCron, growthCron, authorityCron, experimentsCron, partnersCron]) {
      for (const job of ["..", "../..", "sense/../../x", "%2e%2e", "__proto__", "constructor", "SENSE", "daily ", "", "a".repeat(5000)]) {
        const res = await (mod.POST as Handler)(new Request("https://providia.app/x", { method: "POST", headers: { authorization: `Bearer ${SECRET}` } }), { params: Promise.resolve({ job }) });
        expect(res.status, `job '${job.slice(0, 20)}'`).toBe(404);
      }
    }
  });

  test("cronSecretOk is exact and fixed-length", () => {
    expect(cronSecretOk(`Bearer ${SECRET}`, SECRET)).toBe(true);
    for (const bad of [null, undefined, "", SECRET, `Bearer ${SECRET} \u00a0`, `Bearer ${SECRET}x`, `bearer ${SECRET}`, "Bearer " + "é".repeat(60)]) expect(cronSecretOk(bad as string | null, SECRET)).toBe(false);
    expect(cronSecretOk(`Bearer x`, "")).toBe(false);
  });

  test("REGRESSION: no cron or indexnow route compares the secret with a plain string comparison (a non-constant-time check)", () => {
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
    const files = [...walk("src/app/api/cron"), ...walk("src/app/api/indexnow"), ...walk("src/app/api/partners/cron"), ...walk("src/app/api/experiments")].filter((f) => /route\.ts$/.test(f));
    expect(files.length).toBeGreaterThan(8);
    for (const f of files) {
      const src = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
      expect(src, f).not.toMatch(/CRON_SECRET[^\n]*(===|!==)|(===|!==)[^\n]*CRON_SECRET|authorization"\)\s*(===|!==)|`Bearer \$\{secret\}`/);
      if (/CRON_SECRET|cronSecretOk/.test(src)) expect(src, f).toContain("cronSecretOk");
    }
  });
  test("Hostinger migration keeps daily growth intelligence on Supabase pg_cron, not Vercel Cron", () => {
    const migration = readFileSync("supabase/migrations/20261225140254_growth_intelligence_cron_hostinger.sql", "utf8");
    expect(migration).toContain("growth-intelligence");
    expect(migration).toContain("30 5 * * *");
    expect(migration).toContain("private.call_collector(''intelligence'')");
    const workflow = readFileSync(".github/workflows/growth-intelligence.yml", "utf8");
    expect(workflow).toContain("workflow_dispatch");
    expect(workflow).not.toMatch(/^\\s*schedule:/m);
    expect(existsSync("vercel.json")).toBe(false);
  });

});
