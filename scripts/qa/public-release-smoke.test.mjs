import assert from "node:assert/strict";
import test from "node:test";
import { checkPublicRelease, target } from "./public-release-smoke.mjs";

const answer = (status, body, headers = {}) => new Response(body, { status, headers });
const success = (url, init) => {
  assert.equal(init.method, "GET"); assert.equal(init.redirect, "manual"); assert.equal(init.credentials, "omit");
  const hidden = { "x-robots-tag": "noindex, nofollow" };
  switch (url.pathname) {
    case "/api/health": return answer(200, '{"ok":true,"listings":18}', { "content-type": "application/json", "cache-control": "no-store" });
    case "/signup": return answer(200, "<title>Create your account · Providia</title>", hidden);
    case "/privacy": return answer(200, "<title>Privacy Policy · Providia</title>", hidden);
    case "/api/profile/signup-status": return answer(401, '{"reason":"signed-out"}', { ...hidden, "content-type": "application/json" });
    case "/robots.txt": return answer(200, "User-Agent: *\nDisallow: /");
    case "/sitemap.xml": return answer(200, '<urlset><url><loc>' + url.origin + '/privacy</loc></url></urlset>');
  }
};
test("public staging checks pass but cannot approve any release", async () => {
  const r = await checkPublicRelease("staging", "http://127.0.0.1:3000", success);
  assert.equal(r.checks.length, 6); assert.equal(r.publicChecksPassed, true); assert.equal(r.releaseApproved, false);
  assert.equal(r.untested.length, 4);
  assert.equal(r.checks[5].sitemapKind, "urlset");
  assert.equal(r.checks[5].entries, 1);
});
test("known production aliases and credential-bearing origins cannot be probed as stage", () => {
  for (const origin of ["https://providia.app", "https://providia.app.", "https://www.providia.app", "https://providia-rsqp.onrender.com", "https://providia.vercel.app", "https://x:y@demo.example/", "http://demo.example/"]) {
    assert.throws(() => target("staging", origin));
  }
});
test("health can be green while the live signup authority is absent", async () => {
  const r = await checkPublicRelease("live-baseline", "https://providia.app", (u, i) => u.pathname.endsWith("signup-status") ? answer(404, "Old release") : success(u, i));
  assert.equal(r.checks[0].verdict, "pass");
  assert.equal(r.checks[3].verdict, "release-gap"); assert.equal(r.publicChecksPassed, false); assert.equal(r.releaseApproved, false);
});
test("bad redirect is never followed and live URLs in staging sitemap fail", async () => {
  const r = await checkPublicRelease("staging", "https://demo.example", (u, i) => {
    if (u.pathname === "/signup") return answer(307, "", { location: "https://providia.app/signup" });
    if (u.pathname === "/sitemap.xml") return answer(200, "<urlset><url><loc>https://providia.app/privacy</loc></url></urlset>");
    return success(u, i);
  });
  assert.equal(r.checks[1].verdict, "fail"); assert.equal(r.checks[5].verdict, "fail");
});
test("private response fields and indexable staging content fail", async () => {
  const r = await checkPublicRelease("staging", "https://demo.example", (u, i) => {
    if (u.pathname === "/api/profile/signup-status") return answer(401, '{"reason":"signed-out","unexpected":"fixture"}', { "content-type": "application/json", "x-robots-tag": "noindex" });
    if (u.pathname === "/privacy") return answer(200, "<title>Privacy Policy · Providia</title>");
    return success(u, i);
  });
  assert.equal(r.checks[2].verdict, "fail"); assert.equal(r.checks[3].verdict, "fail");
});
test("sitemap index entries are not represented as article counts", async () => {
  const r = await checkPublicRelease("staging", "https://demo.example", (u, i) => u.pathname === "/sitemap.xml" ?
    answer(200, "<sitemapindex><sitemap><loc>https://demo.example/sitemaps/core.xml</loc></sitemap></sitemapindex>") : success(u, i));
  assert.deepEqual(r.checks[5], { path: "/sitemap.xml", status: 200, verdict: "pass", sitemapKind: "sitemap-index", entries: 1 });
});
