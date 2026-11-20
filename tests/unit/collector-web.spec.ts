import { expect, test } from "@playwright/test";
import { htmlToText, structuredPageText } from "../../src/lib/collector/web";

test.describe("collector structured scholarship metadata", () => {
  test("recovers allowlisted social metadata and decodes entities", () => {
    const html = `<html><head>
      <meta property="og:title" content="Global Scholars &amp; Fellows">
      <meta name="description" content="Applications close 30 June 2027">
      <meta name="robots" content="secret-internal-directive">
    </head><body><main><p>Official programme page.</p></main></body></html>`;
    const text = htmlToText(html);
    expect(text).toContain("Official programme page.");
    expect(text).toContain("Global Scholars & Fellows");
    expect(text).toContain("Applications close 30 June 2027");
    expect(text).not.toContain("secret-internal-directive");
  });

  test("walks bounded JSON-LD and extracts only factual fields", () => {
    const html = `<script type="application/ld+json">${JSON.stringify({
      "@context": "https://schema.org",
      "@type": "EducationalOccupationalProgram",
      name: "Future Leaders Scholarship",
      description: "Tuition support for eligible postgraduate applicants.",
      applicationDeadline: "2027-02-15",
      provider: { name: "Example University", url: "https://example.edu/private-path" },
      internalToken: "must-not-appear",
    })}</script>`;
    const text = structuredPageText(html);
    expect(text).toContain("Future Leaders Scholarship");
    expect(text).toContain("Tuition support for eligible postgraduate applicants.");
    expect(text).toContain("2027-02-15");
    expect(text).toContain("Example University");
    expect(text).not.toContain("internalToken");
    expect(text).not.toContain("must-not-appear");
    expect(text).not.toContain("private-path");
  });

  test("ignores malformed JSON-LD and arbitrary script text", () => {
    const html = `<main><p>Visible facts remain.</p></main>
      <script type="application/ld+json">{"name":</script>
      <script>window.__DATA__ = "untrusted hidden deadline 2099-01-01";</script>`;
    expect(() => structuredPageText(html)).not.toThrow();
    const text = htmlToText(html);
    expect(text).toContain("Visible facts remain.");
    expect(text).not.toContain("2099-01-01");
  });

  test("enforces structured and caller output limits", () => {
    const huge = "x".repeat(8_000);
    const html = `<main><p>visible</p></main><meta name="description" content="${huge}">`;
    expect(structuredPageText(html).length).toBeLessThanOrEqual(6_000);
    expect(htmlToText(html, 120)).toHaveLength(120);
  });
});
