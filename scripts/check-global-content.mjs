import { readFileSync } from "node:fs";

const FORBIDDEN = [
  /\bNigeria\b/i,
  /\bNigerian\b/i,
  /\bJAMB\b/i,
  /\bWAEC\b/i,
  /\bNECO\b/i,
  /\+234\b/i,
  /\bNGN\b/i,
  /Africa[- ]first/i,
  /Local\s*[·|/]\s*Africa\s*[·|/]\s*Global/i,
];

/**
 * GLOBAL surfaces only. Market, education-system fixtures and LEGAL content are intentionally scoped elsewhere.
 * A line may carry `globalization-allow` only when the market term is genuinely required by commercial/legal truth
 * or is an explicitly labelled localization demonstration rather than a global default.
 */
const GLOBAL_FILES = [
  "src/app/layout.tsx",
  "src/app/(web)/page.tsx",
  "src/app/(web)/about/page.tsx",
  "src/app/(web)/scholarships/page.tsx",
  "src/app/(web)/opportunities/page.tsx",
  "src/app/(web)/pricing/page.tsx",
  "src/components/landing/GlobalLanding.tsx",
  "src/components/landing/Sections.tsx",
  "src/components/onboarding/GlobalOnboarding.tsx",
  "src/components/web/PricingView.tsx",
  "src/components/web/SiteFooter.tsx",
  "src/components/web/TaxonomyHub.tsx",
  "src/components/web/useViewerCountry.ts",
  "src/proxy.ts",
];

const violations = [];
for (const path of GLOBAL_FILES) {
  let source;
  try { source = readFileSync(path, "utf8"); } catch { continue; }
  source.split(/\r?\n/).forEach((line, index) => {
    if (line.includes("globalization-allow")) return;
    for (const pattern of FORBIDDEN) if (pattern.test(line)) violations.push(`${path}:${index + 1}: ${line.trim()}`);
  });
}

if (violations.length) {
  console.error("Global-content contamination detected:\n" + violations.map((violation) => `- ${violation}`).join("\n"));
  process.exit(1);
}
console.log("Global-content contamination check passed.");
