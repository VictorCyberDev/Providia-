import { test } from "node:test";
import assert from "node:assert/strict";
import { editionHandoff } from "./edition-handoff.mjs";
const url = "https://providia.app/today/2026-12-04";
const base = {
  asOf: "2026-12-04T10:00:00.000Z", editionDate: "2026-12-04", channel: "whatsapp", origin: "published", noNews: false, review: "approved_copy",
  publicCheck: { status: 200, finalUrl: url, canonical: url, at: "2026-12-04T09:55:00.000Z" },
  item: { title: "Sample opportunity (fictional)", action: "Check whether the earlier reference deadline applies to you.", kind: "closing_window", recheckedAt: "2026-12-04T09:30:00.000Z", firstMandatoryCutoff: "2026-12-05T10:00:00.000Z" },
  priorHandoffs: []
};
test("one explicitly labelled draft with stable untracked dated link", () => {
  const result = editionHandoff(base);
  assert.equal(result.state, "draft_only");
  assert.equal(result.text, editionHandoff(base).text);
  assert.deepEqual(result.text.match(/https:\/\/\S+/g), [url]);
  assert.equal(result.receipt.key, "2026-12-04/whatsapp");
  assert.equal(Object.hasOwn(result, "sent"), false);
});
test("preview/revision holds per edition and channel", () => {
  const priorHandoffs = [editionHandoff(base).receipt];
  assert.equal(editionHandoff({ ...base, priorHandoffs }).reason, "already_previewed");
  assert.equal(editionHandoff({ ...base, priorHandoffs, item: { ...base.item, title: "A genuinely revised title" } }).reason, "changed_after_preview_needs_review");
  assert.equal(editionHandoff({ ...base, priorHandoffs, channel: "linkedin" }).state, "draft_only");
});
test("no-news and unknown editorial review never create filler", () => {
  assert.equal(editionHandoff({ ...base, noNews: true }).reason, "no_news_allow_skip");
  assert.equal(editionHandoff({ ...base, review: "unreviewed" }).text, null);
});
test("temporary edition, alias, redirect, parameter or old smoke cannot export", () => {
  assert.equal(editionHandoff({ ...base, origin: "live" }).text, null);
  for (const publicCheck of [
    { ...base.publicCheck, finalUrl: "https://providia.app/today" },
    { ...base.publicCheck, canonical: url + "?utm_source=digest" },
    { ...base.publicCheck, at: "2026-12-04T09:29:59.999Z" },
    { ...base.publicCheck, at: "2026-12-04T10:00:00.001Z" },
    { ...base.publicCheck, status: 404 }
  ]) assert.equal(editionHandoff({ ...base, publicCheck }).text, null);
});
test("strict source freshness inclusive, cutoff exact-exclusive", () => {
  const item = { ...base.item, recheckedAt: "2026-12-04T08:00:00.000Z" };
  assert.equal(editionHandoff({ ...base, item }).state, "draft_only");
  assert.equal(editionHandoff({ ...base, item: { ...item, recheckedAt: "2026-12-04T07:59:59.999Z" } }).text, null);
  assert.equal(editionHandoff({ ...base, item: { ...item, firstMandatoryCutoff: base.asOf } }).text, null);
  assert.equal(editionHandoff({ ...base, item: { ...item, firstMandatoryCutoff: "2026-12-05" } }).text, null);
});
test("smuggled links and mentions do not become forwarding payload", () => {
  for(const title of ["Open https://elsewhere.test", "Add an @example", "A headline\nAnother message", "A hidden \u202e override"])
    assert.equal(editionHandoff({ ...base, item: { ...base.item, title } }).text, null);
});
test("missing history, malformed civil date and wrong UTC edition fail closed", () => {
  assert.equal(editionHandoff({ ...base, priorHandoffs: null }).text, null);
  assert.equal(editionHandoff({ ...base, editionDate: "2026-02-31" }).text, null);
  assert.equal(editionHandoff({ ...base, editionDate: "2026-12-03" }).text, null);
});
