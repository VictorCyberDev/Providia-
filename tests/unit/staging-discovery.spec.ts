import { expect, test } from "@playwright/test";
import { STAGE_ROBOTS_HEADER, stagingDiscovery, stagingRobots } from "../../src/lib/staging-discovery";

const sample = "https://providia-disposable-qa.onrender.com";
const stage = (origin = sample) => ({
  PROVIDIA_STAGE_ORIGIN: origin,
  RENDER_EXTERNAL_URL: origin,
  NEXT_PUBLIC_SITE_URL: origin,
  RENDER: "true",
});

test("existing deploys do not enable staged indexing policy", () => {
  expect(stagingDiscovery({})).toBe(false);
  const live = { ...stage("https://providia-rsqp.onrender.com"), PROVIDIA_STAGE_ORIGIN: undefined };
  expect(stagingDiscovery(live)).toBe(false);
});

test("enables only an identical designated Render origin and emits no advertised sitemap", () => {
  expect(stagingDiscovery(stage())).toBe(true);
  expect(STAGE_ROBOTS_HEADER.split(/,\s*/)).toContain("noindex");
  expect(stagingRobots()).toEqual({ rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/admin"] } });
});

test("refuses known production aliases even if a setting is copied to all three values", () => {
  for (const origin of ["https://providia-rsqp.onrender.com", "https://providia.onrender.com", "https://providia.app", "https://www.providia.app", "https://providia.vercel.app"]) {
    expect(() => stagingDiscovery(stage(origin))).toThrow("designated non-production Render origin");
  }
});

test("rejects cross-wired canonical site, platform service URL, or provider", () => {
  for (const override of [
    { NEXT_PUBLIC_SITE_URL: "https://providia.app" },
    { RENDER_EXTERNAL_URL: "https://providia-rsqp.onrender.com" },
    { RENDER: "false" },
    { RENDER_EXTERNAL_URL: undefined },
  ]) {
    expect(() => stagingDiscovery({ ...stage(), ...override })).toThrow("designated non-production Render origin");
  }
});

test("rejects anything other than a simple HTTPS service origin", () => {
  for (const origin of ["", sample + "/", sample + "?x=1", sample + "#x", sample + ":443", sample.replace("://", "://user@"), sample + ".example.org", sample.replace("https:", "http:")]) {
    expect(() => stagingDiscovery(stage(origin))).toThrow("designated non-production Render origin");
  }
});
