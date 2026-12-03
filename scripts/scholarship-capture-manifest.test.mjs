import assert from "node:assert/strict";
import { test } from "node:test";
import { buildReceipt, collectorTextHash } from "./scholarship-capture-manifest.mjs";

const site = "https://example.org/award";
const html = Buffer.from("<main><nav>skip this</nav><p>" + ("Example &amp; evidence. ".repeat(20)) + "</p></main>");
const good = { sourceUrl: site, finalUrl: site, checkedAtUtc: "2026-12-03T11:13:48.640Z",
  httpStatus: 200, contentType: "text/html; charset=utf-8", captureKind: "response-html" };

test("known archive computes collector-normalized digest, not a transport hash or approval", () => {
  const r = buildReceipt(good, html);
  assert.equal(r.outcome, "needs_fact_review");
  assert.equal(r.collectorTextSha256, collectorTextHash("Example & evidence. ".repeat(20)));
  assert.notEqual(r.collectorTextSha256, r.artifactByteSha256);
});

test("failed HTTP, unavailable status, and cross-origin redirects cannot assert source evidence", () => {
  for (const patch of [{ httpStatus: 503 }, { httpStatus: null }, { finalUrl: "https://somewhere-else.org/award" }]) {
    const r = buildReceipt({ ...good, ...patch }, html);
    assert.equal(r.outcome, "hold");
    assert.equal(r.collectorTextSha256, null);
  }
});

test("renderer archive is retained for review without pretending to be collector HTML", () => {
  const r = buildReceipt({ ...good, captureKind: "renderer-dom-html" }, html);
  assert.equal(r.outcome, "review_only");
  assert.match(r.artifactByteSha256, /^[0-9a-f]{64}$/);
  assert.equal(r.collectorTextSha256, null);
});

test("source must be inspectable and artefact must actually exist", () => {
  assert.equal(buildReceipt(good, null).outcome, "hold");
  assert.equal(buildReceipt(good, Buffer.from("<main>Not enough.</main>")).outcome, "hold");
  assert.throws(() => buildReceipt({ ...good, checkedAtUtc: "2026-12-03" }, html));
});
