// Global letterhead release gate. Run with: node --test tests/global-letterheads.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, writeFileSync, mkdirSync, cpSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
const root = process.cwd();
const queue = JSON.parse(readFileSync(join(root, "docs/research/letterheads-global/priority-10-countries.json"), "utf8"));
const COUNTRIES = ["IN","US","GB","PK","CA","CN","DE","AU","GH","ZA"];
test("exactly 350 uniquely identified candidates across 10 countries", () => {
  assert.equal(queue.records.length, 350);
  assert.equal(new Set(queue.records.map(x=>x.country + "/" + x.institution.toLowerCase())).size,350);
  assert.deepEqual([...new Set(queue.records.map(x=>x.country))].sort(),COUNTRIES.slice().sort());
  for (const country of COUNTRIES) assert.equal(queue.records.filter(x=>x.country === country).length,35);
  assert.ok(queue.records.every(x=>x.status === "research_required"));
});
test("generated catalog cannot include unverified shortlist entries", () => {
  const src=readFileSync(join(root,"src/data/letterheads-global.ts"),"utf8");
  assert.match(src,/GLOBAL_LETTERHEADS/);
  assert.doesNotMatch(src,/research_required/);
});
test("generator parses and runs in an isolated empty research directory", () => {
  const tmp=mkdtempSync(join(tmpdir(),"letterheads-global-"));
  try {
    mkdirSync(join(tmp,"scripts"),{recursive:true});
    mkdirSync(join(tmp,"src","data"),{recursive:true});
    cpSync(join(root,"scripts","build-letterheads-global.mjs"),join(tmp,"scripts","build-letterheads-global.mjs"));
    const p=spawnSync(process.execPath,["scripts/build-letterheads-global.mjs"],{cwd:tmp,encoding:"utf8"});
    assert.equal(p.status,0,p.stderr);
    assert.match(readFileSync(join(tmp,"src","data","letterheads-global.ts"),"utf8"),/GLOBAL_LETTERHEADS: Letterhead\[\] = \[\]/);
  } finally {rmSync(tmp,{recursive:true,force:true});}
});
test("generator rejects an institution without authorization even with two sources", () => {
  const tmp=mkdtempSync(join(tmpdir(),"letterheads-review-"));
  try {
    mkdirSync(join(tmp,"scripts"),{recursive:true});
    mkdirSync(join(tmp,"src","data"),{recursive:true});
    mkdirSync(join(tmp,"docs","research","letterheads-global","verified"),{recursive:true});
    cpSync(join(root,"scripts","build-letterheads-global.mjs"),join(tmp,"scripts","build-letterheads-global.mjs"));
    const example={id:"us-fake-example",country:"US",institution:"Synthetic Example University",shortName:"SEU",officialWebsite:"https://example.edu",sources:["https://example.edu/about","https://registry.example.edu/entry"],addressLines:["Example City"],colors:{primary:"#112233",accent:"#445566"},crest:{kind:"shield",monogram:"SEU"},layout:"centered",reviewedAt:"2026-11-18",reviewedBy:"test-only"};
    writeFileSync(join(tmp,"docs","research","letterheads-global","verified","example.json"),JSON.stringify([example]));
    const p=spawnSync(process.execPath,["scripts/build-letterheads-global.mjs"],{cwd:tmp,encoding:"utf8"});
    assert.notEqual(p.status,0);
    assert.match(p.stderr,/authorization/);
  } finally {rmSync(tmp,{recursive:true,force:true});}
});

test("reconciliation accounts for all 28 non-exact ROR results without implying authorization", () => {
  const audit=JSON.parse(readFileSync(join(root,"docs/research/letterheads-global/reconciliation-28.json"),"utf8"));
  const exact=JSON.parse(readFileSync(join(root,"docs/research/letterheads-global/evidence/ror-enrichment-current.json"),"utf8"));
  assert.equal(audit.selected.length,21);
  assert.equal(audit.pending.length,7);
  assert.equal(exact.records.length,350);
  assert.equal(exact.records.filter(x=>x.confidence==="exact").length,322);
  assert.equal(audit.selected.length+audit.pending.length+322,350);
  assert.ok(audit.pending.every(x=>x.status==="official-site-identified" && x.website && x.sources?.length>=2));
});
test("typed draft output must disclose no affiliation in printable document", () => {
  const source=readFileSync(join(root,"src/components/letters/LetterDocument.tsx"),"utf8");
  assert.match(source,/Unofficial draft for referee review/);
  assert.match(source,/not issued or endorsed by a university/);
});
