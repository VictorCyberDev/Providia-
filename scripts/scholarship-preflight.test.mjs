
import assert from "node:assert/strict";
import { test } from "node:test";
import { preflight } from "./scholarship-preflight.mjs";
const LAYERS = ["editorial", "legacy", "collected", "cycles", "programmes", "sources"];

const asOf = "2026-12-03";
const positive = {title:"Verified award",slug:"verified-award",provider:"Award institution",opens:"2026-11-01",deadline:"2027-01-01",officialUrl:"https://awards.example.org/award",applicationUrl:"https://apply.example.org/award",verifiedOn:asOf,portalCheckedOn:asOf,portalStatus:"open",sources:["https://awards.example.org/award","https://awards.example.org/instructions"],funding:"partial",amountText:"US$5,000",eligibleCountries:["NG"],levels:["postgraduate"],eligibilityNote:"Eligible applicants must hold a bachelor’s degree and be Nigerian citizens",feeNote:"Provider did not publish a fee",deadlineNote:"Provider did not publish a cutoff hour",editorialNotes:"Sponsor lists both terms and application instructions",reviewedBy:"Providia editorial"};
const inv = () => ({capturedOn:asOf,editorialCommit:"fixture",counts:Object.fromEntries(LAYERS.map(k => [k,0])),layers:Object.fromEntries(LAYERS.map(k => [k,[]]))});
const run = (change={}, inventory=inv()) => preflight({asOf,candidates:[{...positive,...change}],inventory})[0];
test("valid award produces only review-ready metadata", () => assert.deepEqual(run(), {slug:"verified-award",title:"Verified award",status:"review_ready",errors:[]}));
test("impossible, unknown, closed, same-day, inverted or not-yet-open windows are held", () => {
  for (const change of [{opens:""},{deadline:"2027-02-30"},{deadline:asOf},{deadline:"2026-11-30"},{opens:"2026-12-04"},{deadline:"2026-10-01"}]) assert.equal(run(change).status,"hold");
});
test("stale or unavailable portal is held independently of terms", () => {
  for (const change of [{portalCheckedOn:"2026-12-02"},{verifiedOn:"2026-12-02"},{portalStatus:"unknown"},{applicationUrl:"https://x@y.org/apply"}]) assert.equal(run(change).status,"hold");
});
test("trackers and anchors cannot pretend to be a second independent source page", () => assert.equal(run({sources:[positive.officialUrl,positive.officialUrl+"?utm_source=x#apply"]}).status,"hold"));
test("no fabricated or blank eligibility defaults", () => assert.equal(run({eligibleCountries:[],levels:["doctoral"],funding:"unknown"}).status,"hold"));
test("missing or incomplete layer aborts instead of treating it as no matches", () => {
  const a=inv();delete a.layers.programmes;assert.throws(() => run({},a));
  const b=inv();b.counts.sources=1;assert.throws(() => run({},b));
});
test("aliases and previous year variants are detected in each layer", () => {
  for (const layer of LAYERS) {
    const snapshot=inv();snapshot.layers[layer]=[{title:"Verified award 2025/26"}];snapshot.counts[layer]=1;
    assert.ok(run({},snapshot).errors.includes("duplicate in "+layer));
  }
  const snapshot=inv();snapshot.layers.editorial=[{title:"Other title",officialUrl:"https://www.awards.example.org/award/?utm_source=x"}];snapshot.counts.editorial=1;
  assert.ok(run({},snapshot).errors.includes("duplicate in editorial"));
});
test("a shared canonical evidence URL holds both batch entries", () => {
  const second={...positive,slug:"other-award",title:"Other award"};
  const result=preflight({asOf,candidates:[positive,second],inventory:inv()});
  assert.ok(result.every(row => row.status==="hold" && /shared canonical/.test(row.errors.join(" "))));
});
