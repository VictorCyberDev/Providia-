import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

const api = readFileSync("src/app/api/admin/collector-quarantine/route.ts", "utf8");
const shell = readFileSync("src/components/admin/AdminShell.tsx", "utf8");
const ui = readFileSync("src/components/admin/CollectorQuarantineAdmin.tsx", "utf8");

test.describe("M00 editorial quarantine admin authority boundary", () => {
  test("GET and POST both pass through the existing verified-admin + origin security gate", () => {
    expect(api.match(/await adminOnly\(request\)/g)).toHaveLength(2);
    expect(api).toContain("if (\"error\" in g) return g.error");
    expect(api).toContain("g.userId");
  });
  test("all mutation goes through the audited service RPC, not direct record update", () => {
    expect(api).toContain('g.db.rpc("collector_quarantine_decide"');
    expect(api).not.toMatch(/g\.db\.from\("collected_opportunities"\)\.update\(/);
    expect(api).not.toMatch(/p_actor_ref:\s*(b\.|input\.)/);
    expect(api).toContain("p_actor_ref: `admin:${actor}`");
  });
  test("admin-only review UI is discoverable in the admin navigation and explicit about release conditions", () => {
    expect(shell).toContain('/admin/collector-quarantine');
    expect(ui).toContain("Every action is audited");
    expect(ui).toContain("Clearance requires another editor");
    expect(ui).toContain('method: "POST"');
  });
});
