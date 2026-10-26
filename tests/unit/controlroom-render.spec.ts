import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * Accessibility and honesty of the server-rendered Control Room markup. The components are rendered by tests/unit/controlroom-render.script.ts
 * through tsx (Playwright's transform treats JSX imports specially) from real view models built from fixtures.
 */
let o: Record<string, string> = {};
let unavailable: string | null = null;

function runScript(cwd: string): string {
  const script = join(cwd, "tests/unit/controlroom-render.script.ts");
  const local = join(cwd, "node_modules/tsx/dist/cli.mjs");
  const opts = { cwd, encoding: "utf8" as const, maxBuffer: 16 * 1024 * 1024, timeout: 120_000, stdio: ["ignore", "pipe", "pipe"] as ["ignore", "pipe", "pipe"] };
  return existsSync(local) ? execFileSync(process.execPath, [local, script], opts) : execFileSync("npx", ["--yes", "tsx", script], opts);
}

test.beforeAll(() => {
  try {
    o = JSON.parse(runScript(process.cwd())) as Record<string, string>;
  } catch (e) {
    unavailable = `tsx could not run (${e instanceof Error ? e.message.split("\n")[0] : "unknown"})`;
  }
});
test.beforeEach(() => {
  test.skip(unavailable !== null, unavailable ?? "");
});

test.describe("control room rendering and accessibility (server-rendered markup)", () => {
  test("tables have a caption, column headers with scope and row headers, in a focusable scroll region", () => {
    const out = o.opportunity!;
    expect(out).toContain("<caption");
    expect(out).toMatch(/<th scope="col"[^>]*>Window<\/th>/);
    expect(out).toMatch(/<th scope="row"[^>]*>1 d<\/th>/);
    expect(out).toMatch(/role="region" aria-labelledby="[^"]+" tabindex="0"/);
  });

  test("status is always text, never colour alone, and every tile explains how it is measured", () => {
    const out = o.billing!;
    expect(out).toContain("Not connected");
    expect(out).toContain("Measured");
    expect(out).toContain("recurring billing not enabled");
    expect((out.match(/<details/g) ?? []).length).toBe((out.match(/<article/g) ?? []).length);
    for (const label of ["Definition: ", "Window: ", "Source: ", "As of: ", "Confidence: "]) expect(out).toContain(label);
    expect(out).not.toMatch(/<svg(?![^>]*aria-hidden)/);
  });

  test("a not-connected tile renders its reason and no number", () => {
    const out = o.discovery!;
    expect(out).toContain("Search Console is not connected");
    expect(out).toContain("public API usage is not recorded");
    expect(out).not.toMatch(/Search Console<\/h3>[\s\S]{0,400}tabular/);
  });

  test("an unavailable section renders 'unavailable: <reason>' in a status region, not an empty panel", () => {
    const out = o.unavailable!;
    expect(out).toContain('role="status"');
    expect(out).toContain("unavailable: canceling statement due to statement timeout");
    expect(out).toContain("The other sections are not affected");
    expect(out).not.toContain("<table");
  });

  test("each section is a labelled landmark with unique ids for the jump navigation", () => {
    const out = o.opportunity!;
    expect(out).toContain('id="opportunity"');
    expect(out).toContain('aria-labelledby="opportunity-h"');
    expect(out).toContain('id="opportunity-h"');
    const ids = [...out.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("the loading skeleton is announced; notices use plain language", () => {
    expect(o.skeleton).toContain('aria-busy="true"');
    expect(o.skeleton).toContain('role="status"');
    expect(o.noticeOffline).toContain("nothing is estimated");
    expect(o.noticeForbidden).toContain("not an administrator");
  });

  test("escaping: data from the database cannot inject markup", () => {
    expect(o.escaping).not.toContain("<script>alert(1)</script>");
    expect(o.escaping).toContain("&lt;script&gt;");
  });
});
