import { expect, test } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { GET as cronGet } from "../../src/app/api/cron/authority/[job]/route";
import { GET as personalGet, POST as personalPost } from "../../src/app/api/today/personal/route";
import { renderAtom } from "../../src/lib/today/atom";
import type { NewsroomListing } from "../../src/lib/today/public";

const SECRET = "test-cron-secret-0123456789";
const cron = (job: string, headers: Record<string, string> = {}, qs = "") => cronGet(new Request(`https://providia.app/api/cron/authority/${job}${qs}`, { headers }), { params: Promise.resolve({ job }) });

test.describe("authority cron routes", () => {
  test.beforeEach(() => {
    process.env.CRON_SECRET = SECRET;
  });

  test("404 without the bearer secret, with a wrong one, and for unknown jobs (nothing leaks)", async () => {
    for (const h of [{}, { authorization: "Bearer wrong" }, { authorization: SECRET }] as Array<Record<string, string>>) {
      const r = await cron("compile", h);
      expect(r.status).toBe(404);
      expect(await r.text()).toBe("Not found");
    }
    expect((await cron("nope", { authorization: `Bearer ${SECRET}` })).status).toBe(404);
    delete process.env.CRON_SECRET;
    expect((await cron("compile", { authorization: "Bearer undefined" })).status).toBe(404);
  });

  test("compile refuses any day but the current UTC day: a past day is never rebuilt from today's data", async () => {
    const r = await cron("compile", { authorization: `Bearer ${SECRET}` }, "?date=2026-01-01");
    expect(r.status).toBe(400);
    expect(((await r.json()) as { error: string }).error).toMatch(/current UTC day/);
    const bad = await cron("compile", { authorization: `Bearer ${SECRET}` }, "?date=yesterday");
    expect(bad.status).toBe(400);
  });
});

test.describe("personal Today API privacy", () => {
  const post = (body: string) => personalPost(new Request("https://providia.app/api/today/personal", { method: "POST", body, headers: { "content-type": "application/json" } }));

  test("POST compiles from the allowlisted context only and is never cacheable", async () => {
    const r = await post(JSON.stringify({ country: "NG", fields: ["computing"], savedIds: [], cgpa: { value: 4.9, scale: 5 }, dob: "2003-04-17", phone: "+2348012345678", institution: "Canary University", guardian: { email: "g@canary.test" } }));
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toContain("no-store");
    const text = await r.text();
    for (const canary of ["4.9", "2003-04-17", "+234", "Canary", "g@canary"]) expect(text).not.toContain(canary);
    const j = JSON.parse(text) as { edition: { sections: unknown[] } };
    expect(j.edition.sections).toHaveLength(5);
  });

  test("an oversized body is refused; bad JSON is a 400; a signed-out GET is a 401", async () => {
    expect((await post("x".repeat(20_000))).status).toBe(413);
    expect((await post("{not json")).status).toBe(400);
    const g = await personalGet(new Request("https://providia.app/api/today/personal"));
    expect(g.status).toBe(401);
    expect(g.headers.get("cache-control")).toContain("no-store");
  });
});

test.describe("newsroom Atom feed", () => {
  const item = (o: Partial<NewsroomListing>): NewsroomListing => ({ slug: "a", franchise: "new_opportunity", title: "A & B <x>", summary: 's "q"', updatedOn: "2026-09-27", editionDate: "2026-09-27", origin: "published", ...o });

  test("valid Atom, escaped, dated from recorded dates; an undated item is left out rather than given an invented timestamp", () => {
    const xml = renderAtom([item({}), item({ slug: "b", updatedOn: null, editionDate: null }), item({ slug: "c", updatedOn: null, editionDate: "2026-09-20" })], "https://providia.app", "2026-10-01");
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom">')).toBe(true);
    expect(xml).toContain("<title>A &amp; B &lt;x&gt;</title>");
    expect(xml).toContain("https://providia.app/newsroom/a");
    expect(xml).not.toContain("/newsroom/b");
    expect(xml).toContain("<updated>2026-09-27T00:00:00Z</updated>");
    expect((xml.match(/<entry>/g) ?? []).length).toBe(2);
  });

  test("an empty newsroom is an empty, valid feed stamped with the evaluation date", () => {
    const xml = renderAtom([], "https://providia.app", "2026-10-01");
    expect(xml).toContain("<updated>2026-10-01T00:00:00Z</updated>");
    expect(xml).not.toContain("<entry>");
  });
});

test.describe("static guarantees", () => {
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
  const owned = ["src/domain/authority", "src/domain/today", "src/domain/distribution", "src/lib/authority", "src/lib/today", "src/lib/distribution", "src/app/(web)/today", "src/app/(web)/newsroom", "src/app/app/today", "src/app/api/today", "src/app/api/cron/authority"].flatMap(walk).filter((f) => /\.(ts|tsx)$/.test(f));

  test("none of the workstream's code touches payments, billing, paystack or plan entitlements", () => {
    for (const f of owned) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/paystack|@\/lib\/payments|@\/lib\/billing|api\/pay|plan-server|\.plan\b|plus_until|paid_until/);
    }
  });

  test("Plus status never affects what is compiled, ranked or sent: no plan field is read anywhere in the workstream", () => {
    for (const f of owned) expect(readFileSync(f, "utf8"), f).not.toMatch(/isPlus|plan\.tier|profiles?\.plan/);
  });

  test("public compilers are given no user context: the domain compilers never import the personal module", () => {
    for (const f of owned.filter((x) => x.startsWith("src/domain/today") && !x.endsWith("personal.ts"))) expect(readFileSync(f, "utf8"), f).not.toMatch(/from "\.\/personal"/);
    for (const f of owned.filter((x) => x.startsWith("src/domain/authority") || x.startsWith("src/domain/distribution"))) expect(readFileSync(f, "utf8"), f).not.toMatch(/today\/personal/);
  });

  test("migrations 0070-0074: every new table has RLS enabled and no client grant, every file states its rollback, only this workstream's range is used", () => {
    const dir = "supabase/migrations";
    const files = readdirSync(dir).filter((f) => /^007[0-4]_/.test(f));
    expect(files).toHaveLength(5);
    const all = files.map((f) => readFileSync(join(dir, f), "utf8"));
    for (const [i, src] of all.entries()) expect(src, files[i]).toMatch(/Rollback:/i);
    const sql = all.join("\n");
    const tables = [...sql.matchAll(/create table public\.([a-z_]+)/g)].map((m) => m[1]);
    expect(tables.sort()).toEqual(["authority_compile_runs", "authority_fact_refs", "distribution_deliveries", "today_editions"]);
    for (const t of tables) {
      expect(sql, t).toMatch(new RegExp(`alter table public\\.${t} enable row level security`));
      expect(sql, t).toMatch(new RegExp(`revoke all on table[^;]*public\\.${t}[^;]*from public, anon, authenticated`));
    }
    expect(sql).not.toMatch(/grant [^;]*\bto (anon|authenticated)\b/);
    for (const fn of sql.matchAll(/create or replace function public\.([a-z_]+)\(/g)) {
      if (fn[1] === "distribution_idempotency_key" || fn[1] === "distribution_backoff_seconds") continue;
      expect(sql, fn[1]).toMatch(new RegExp(`${fn[1]}[\\s\\S]{0,400}security definer set search_path = public, pg_temp`));
    }
  });

  test("the schedules are pg_cron through the existing private.call_collector, never GitHub Actions", () => {
    const src = readFileSync("supabase/migrations/0074_cron_authority.sql", "utf8");
    for (const j of ["authority/compile", "authority/distribute", "authority/freshness"]) expect(src).toContain(`private.call_collector('${j}')`);
    expect(owned.concat(readdirSync("src/app/api/cron/authority/[job]").map((f) => join("src/app/api/cron/authority/[job]", f))).every((f) => !/github\/workflows|actions\/checkout/.test(readFileSync(f, "utf8")))).toBe(true);
  });
});
