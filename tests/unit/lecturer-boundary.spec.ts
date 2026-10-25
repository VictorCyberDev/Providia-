import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as domain from "../../src/domain/lecturer";
import * as provider from "../../src/lib/lecturer/provider";
import * as quota from "../../src/lib/lecturer/quota";
import * as ratelimit from "../../src/lib/lecturer/ratelimit";
import * as service from "../../src/lib/lecturer/service";
import * as state from "../../src/lib/lecturer/state";

/** Boundary: the lecturer teaches. It exposes nothing that writes evidence, completion, results, validation or certificates. */
const FORBIDDEN_EXPORT = /(record|write|save|persist|insert|issue|certif|credential|award|grant|validate|accept|complete|markComplete|pass(ed)?\b|grade|score|unlock|enrol)/i;

const exportsOf = (name: string, m: Record<string, unknown>) => Object.keys(m).filter((k) => typeof m[k] === "function").map((k) => `${name}.${k}`);

test("no exported function in the lecturer modules writes learner state", () => {
  const fns = [...exportsOf("domain", domain), ...exportsOf("provider", provider), ...exportsOf("quota", quota), ...exportsOf("ratelimit", ratelimit), ...exportsOf("service", service), ...exportsOf("state", state)];
  expect(fns.length).toBeGreaterThan(10);
  expect(fns.filter((f) => FORBIDDEN_EXPORT.test(f.split(".")[1]))).toEqual([]);
});

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
const owned = [...files("src/domain/lecturer"), ...files("src/lib/lecturer"), ...files("src/app/api/learn/lecturer"), "src/components/learn/LecturerPanel.tsx"];
const src = (f: string) => readFileSync(f, "utf8");

test("no lecturer source imports the evidence writer or any payment/certificate module", () => {
  for (const f of owned) {
    const s = src(f);
    expect(s, f).not.toMatch(/recordEvidence/);
    expect(s, f).not.toMatch(/record_learner_evidence/);
  }
});

test("lecturer sources never import payments or paystack", () => {
  for (const f of owned) expect(src(f), f).not.toMatch(/from\s+["'][^"']*(paystack|payments)[^"']*["']/);
});

test("the only database tables and RPCs the server side touches are the read-only ledger and usage accounting", () => {
  const server = owned.filter((f) => f.includes("src/lib/lecturer") || f.includes("src/app/api"));
  const tables = new Set<string>();
  const rpcs = new Set<string>();
  for (const f of server) {
    for (const m of src(f).matchAll(/\.from\(["']([a-z_]+)["']\)/g)) tables.add(m[1]);
    for (const m of src(f).matchAll(/\.rpc\(["']([a-z_]+)["']/g)) rpcs.add(m[1]);
  }
  expect([...tables]).toEqual(["ai_usage"]); // the evidence ledger is read only through loadEvidence
  expect([...rpcs].sort()).toEqual(["ai_take"]);
});

test("writes are confined to ai_usage in quota.ts", () => {
  for (const f of owned) {
    const writes = /\.(insert|update|upsert)\(|\.from\([^)]*\)\.delete\(/.test(src(f));
    if (f.endsWith("src/lib/lecturer/quota.ts")) expect(writes).toBe(true);
    else expect(writes, f).toBe(false);
  }
  const q = src("src/lib/lecturer/quota.ts");
  expect([...q.matchAll(/\.from\(["']([a-z_]+)["']\)/g)].every((m) => m[1] === "ai_usage")).toBe(true);
});

test("the response type has no field that can carry an answer key or a result", () => {
  const t = src("src/domain/lecturer/types.ts");
  const resp = t.slice(t.indexOf("export interface LecturerResponse"));
  expect(resp).not.toMatch(/answer|correct|score|result|certificate|complete/i);
  const quizItem = t.slice(t.indexOf("export interface LecturerQuizItem"), t.lastIndexOf("/**", t.indexOf("export interface LecturerResponse")));
  expect(quizItem).not.toMatch(/\banswer\b|correctChoice/);
});

test("the UI component exposes no state-writing call besides the lecturer API", () => {
  const c = src("src/components/learn/LecturerPanel.tsx");
  const urls = [...c.matchAll(/fetch\(["'`]([^"'`]+)["'`]/g)].map((m) => m[1]);
  expect(urls).toEqual(["/api/learn/lecturer"]);
});
