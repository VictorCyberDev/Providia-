import assert from "node:assert/strict";
import { test } from "node:test";
import { verifySitemap } from "../scripts/verify-sitemap.mjs";

const SITE = "https://providia.app";
const PROBE = "https://preview.example";
const route = "/scholarships/for/nigerian-students";
const make = ({ advertised = SITE, indexOrigin = SITE, pageOrigin = SITE, canonical = SITE + route, duplicate = false, googlebot = false, missing = false, redirect = false, privateUrl = false } = {}) => ({
  "/robots.txt": [200, "User-agent: *\nDisallow: /admin\nSitemap: " + advertised + "/sitemap.xml\n"],
  "/sitemap.xml": [200, "<sitemapindex><sitemap><loc>" + indexOrigin + "/sitemaps/core.xml</loc></sitemap></sitemapindex>"],
  "/sitemaps/core.xml": [200, "<urlset><url><loc>" + pageOrigin + route + (privateUrl ? "?source=x" : "") + "</loc></url>" + (duplicate ? "<url><loc>https://wrong.example" + route + "</loc></url>" : "") + "</urlset>"],
  [route]: [redirect ? 308 : 200, (missing ? "" : "<link href='" + canonical + "' rel='canonical'>") + (googlebot ? '<meta content="noindex" name="Googlebot">' : "")],
});
const verify = async (options, pattern, expectedCanonicalOrigin = SITE) => {
  const map = make(options);
  const report = await verifySitemap({baseUrl: PROBE, expectedCanonicalOrigin, fetchImpl: async (url, opt) => {
    assert.equal(new URL(url).origin, PROBE);
    assert.equal(opt.redirect, "manual");
    const [status, body] = map[new URL(url).pathname] ?? [404, ""];
    return new Response(body, { status });
  }});
  if (!pattern) assert.deepEqual(report.errors, []);
  else assert.match(report.errors.join("\n"), pattern);
  return report;
};

test("a public origin stays canonical when a separate preview host is probed", async () => {
  await verify({}, null);
});

test("rejects a robots sitemap on the wrong host", async () => {
  await verify({advertised:"http://localhost:3000"}, /robots.txt: expected canonical origin/);
});

test("rejects a child sitemap on the wrong host", async () => {
  await verify({indexOrigin:"https://wrong.example"}, /sitemap.xml: expected canonical origin/);
});

test("rejects a listed page on the wrong host", async () => {
  await verify({pageOrigin:"https://wrong.example"}, /sitemaps\/core.xml: expected canonical origin/);
});

test("rejects a canonical with the right path but wrong host", async () => {
  await verify({canonical:"https://wrong.example" + route}, /canonical does not match/);
});

test("rejects a canonical containing a fragment", async () => {
  await verify({canonical:SITE + route + "#faq"}, /without credentials, query or fragment/);
});

test("strict mode requires a canonical", async () => {
  await verify({missing:true}, /missing canonical/);
});

test("rejects agent-specific Googlebot noindex", async () => {
  await verify({googlebot:true}, /meta robots/);
});

test("detects pathname duplicates even with differing hosts", async () => {
  await verify({duplicate:true}, /pathname is listed more than once/);
});

test("rejects parameterized sitemap page URLs", async () => {
  await verify({privateUrl:true}, /query or fragment/);
});

test("fails when a listed page redirects", async () => {
  await verify({redirect:true}, /HTTP 308/);
});

test("local mode permits alternate canonical origin", async () => {
  await verify({canonical:"http://localhost:3000" + route}, null, "");
});

test("local mode warns on a missing canonical", async () => {
  const result = await verify({missing:true}, null, "");
  assert.match(result.warnings.join("\n"), /missing canonical/);
});

test("strict mode rejects a non-HTTPS canonical origin", async () => {
  await assert.rejects(verifySitemap({expectedCanonicalOrigin:"http://providia.app"}), /HTTPS origin/);
});
