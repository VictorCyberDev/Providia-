import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { ELIGIBILITY_ORDER, ELIGIBILITY_STATES, FIT_LABEL, PRIORITY_LABEL, RECENT_DAYS, TRUST_TERMS } from "../../src/lib/trust-glossary";
import { recencyOf } from "../../src/lib/recency";

const ROOT = join(__dirname, "../../src");
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

test.describe("R0 trust glossary", () => {
  test("eligibility has exactly four states with distinct labels", () => {
    expect(ELIGIBILITY_ORDER).toHaveLength(4);
    const labels = ELIGIBILITY_ORDER.map((s) => ELIGIBILITY_STATES[s].label);
    expect(new Set(labels).size).toBe(4);
    expect(labels).toEqual(["Eligible on confirmed checks", "Not eligible on confirmed checks", "Need more information", "Needs review"]);
  });

  test("no phrase names two concepts: priority words never reuse an eligibility label", () => {
    const eligibility = new Set(ELIGIBILITY_ORDER.map((s) => ELIGIBILITY_STATES[s].label));
    for (const label of Object.values(PRIORITY_LABEL)) expect(eligibility.has(label), label).toBe(false);
    for (const label of Object.values(FIT_LABEL)) expect(eligibility.has(label), label).toBe(false);
  });

  test("check-date labels remain distinct from verification status", () => {
    expect(recencyOf("2026-10-12", "2026-10-15").label).toBe("Checked 3 days ago");
    expect(recencyOf("2026-10-15", "2026-10-15").label).toBe("Checked today");
    expect(recencyOf("2026-10-14", "2026-10-15").label).toBe("Checked 1 day ago");
    expect(recencyOf(`2026-09-24`, "2026-10-15").state).toBe("recent");
    expect(recencyOf("2026-09-23", "2026-10-15")).toMatchObject({ state: "stale", label: `Checked over ${RECENT_DAYS} days ago` });
    expect(recencyOf(undefined, "2026-10-15").state).toBe("unknown");
    for (const term of Object.values(TRUST_TERMS)) expect(term.label).not.toMatch(/verified/i);
  });

  test("the eligibility, priority and fit wording is defined only in the glossary", () => {
    const phrases = ["Eligible on confirmed checks", "Not eligible on confirmed checks", "Need more information", "Needs review", "Check details first", "Add your details first", "Strong fit", "Mixed fit", "Limited fit", "Fit needs more info"];
    const offenders: string[] = [];
    for (const file of walk(ROOT)) {
      if (file.endsWith("trust-glossary.ts") || file.endsWith("data/opportunities.ts")) continue;
      const text = readFileSync(file, "utf8")
        .split("\n")
        .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
        .join("\n");
      for (const phrase of phrases) if (text.includes(`"${phrase}"`) || text.includes(`>${phrase}<`)) offenders.push(`${file.replace(ROOT, "src")}: ${phrase}`);
    }
    expect(offenders).toEqual([]);
  });

  test("Verified by Providia is a semantic trust state, never a generic/sponsored decoration", () => {
    const offenders: string[] = [];
    for (const file of walk(join(ROOT, "components")).concat(walk(join(ROOT, "app")))) {
      if (/\/(admin|auth)\//.test(file) || /ControlRoom|CodeVerify|SecuritySheets|Fields\.tsx/.test(file)) continue;
      const lines = readFileSync(file, "utf8").split("\n");
      lines.forEach((line, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
        if (/\bVerified\b/i.test(line) && !/Verified by Providia|verified-not-listed|emailVerified|googleVerified|Email verified|Verified by Google|verification/i.test(line)) {
          offenders.push(`${file.replace(ROOT, "src")}:${i + 1}: ${line.trim().slice(0, 120)}`);
        }
        if (/Verified by Providia/i.test(line) && /sponsor|advertis|paid placement/i.test(line)) {
          offenders.push(`${file.replace(ROOT, "src")}:${i + 1}: verification mixed with sponsorship`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });

  test("match percentages only appear in explicit explainable Match Ring / demonstration surfaces", () => {
    const allowed = new Set([
      join(ROOT, "components/brand/MatchRing.tsx"),
      join(ROOT, "components/landing/GlobalLanding.tsx"),
      join(ROOT, "components/intel/WhyPanel.tsx"),
    ]);
    const offenders: string[] = [];
    for (const file of walk(join(ROOT, "components")).concat(walk(join(ROOT, "app")))) {
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
          if (/%\s*(example )?(match|fit)|match\.score\b[^\n]*%|score\}%|matchLabel/.test(line) && !allowed.has(file)) {
            offenders.push(`${file.replace(ROOT, "src")}:${i + 1}: ${line.trim().slice(0, 120)}`);
          }
        });
    }
    expect(offenders).toEqual([]);
  });

  test("no page or component promises \"unlimited\": every AI feature shares a daily allowance", () => {
    const offenders: string[] = [];
    for (const file of walk(join(ROOT, "components")).concat(walk(join(ROOT, "app")), walk(join(ROOT, "services")), walk(join(ROOT, "content")))) {
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
          if (/unlimited/i.test(line)) offenders.push(`${file.replace(ROOT, "src")}:${i + 1}: ${line.trim().slice(0, 100)}`);
        });
    }
    expect(offenders).toEqual([]);
  });

  test("vault wording makes only the claims the storage setup backs", () => {
    const offenders: string[] = [];
    for (const file of walk(join(ROOT, "components")).concat(walk(join(ROOT, "app")))) {
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
          if (/end-to-end|Encrypted\.|Encrypted in your|encrypted and locked|Encrypted document|short-lived links|under 1 MB|no extra permissions/i.test(line)) offenders.push(`${file.replace(ROOT, "src")}:${i + 1}: ${line.trim().slice(0, 100)}`);
        });
    }
    expect(offenders).toEqual([]);
  });
});
