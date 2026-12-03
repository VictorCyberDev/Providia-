import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { auditEvidence, classifyEdition, fingerprint } from "../../scripts/qa/learn-editorial-evidence.mjs";

const today = "2026-12-03";
const lessons = [
  {id: "plan", objectives: ["Identify the mandatory submission steps"], explanation: "EPFL requires external candidates to validate applications by December 15.", exercise: {prompt:"Create a deadline checklist with two stages.", selfCheck:"Your checklist separately identifies the earlier submission cutoff."}},
  {id: "verify", objectives: ["Check source precision without making assumptions"], recap: "Source dates may be provisional even when a date is printed.", exercise: {prompt:"Create a source verification note and list two checks.", selfCheck:"Your note labels publication uncertainty explicitly."}},
];
const course = { slug: "scholarship-evidence", version: "2.0.0", modules: [{id:"apply", lessons}] };
const raw = JSON.stringify(course);
const sample = {
  schemaVersion:1, slug:course.slug, version:course.version, contentSha256:fingerprint(raw),
  review:{author:"Taylor Draft", reviewer:"Morgan Editor", reviewedOn:"2026-12-02", decision:"approve", notes:"Reviewed authoring exercise and checked evidence linkage."},
  lessons:[
    {moduleId:"apply",lessonId:"plan",outcome:lessons[0].objectives[0],practice:{deliverable:"deadline checklist",successCheck:"identifies the earlier submission cutoff"},claims:[{excerpt:"external candidates to validate applications by December 15",url:"https://www.epfl.ch/education/master/master-excellence-fellowships/how-to-apply/",locator:"External candidates, deadline"}]},
    {moduleId:"apply",lessonId:"verify",outcome:lessons[1].objectives[0],practice:{deliverable:"source verification note",successCheck:"labels publication uncertainty explicitly"},claims:[{excerpt:"Source dates may be provisional",url:"https://admissions.kaust.edu.sa/how-to-apply/admission-timelines",locator:"Timeline disclaimer"}]},
  ],
};
const changed = (mutate) => { const e = structuredClone(sample); mutate(e); return e; };
const audit = (e) => auditEvidence(course, raw, e, today);
const has = (result, violation) => assert.ok(result.includes(violation), JSON.stringify(result));

test("only new and major releases require the additional evidence", () => {
  assert.equal(classifyEdition(undefined, course),"new");
  assert.equal(classifyEdition({version:"1.2.3"},course),"major");
  assert.equal(classifyEdition({version:"2.0.0"},{version:"2.4.1"}),"existing");
  assert.equal(classifyEdition({version:"3.0.0"},course),"invalid-version");
  assert.equal(classifyEdition({version:"2.0.0"},{version:"2.0"}),"invalid-version");
});

test("accepts exact synthetic approval and references without fetching them", () => {
  assert.deepEqual(audit(sample), []);
  assert.deepEqual(audit(undefined), ["missing-evidence"]);
  has(auditEvidence(course, raw+"\n", sample,today), "exact-edition-mismatch");
  has(audit(changed(x=>x.version="2.0.1")), "exact-edition-mismatch");
});

test("rejects self-review, placeholder reviewer, future/invalid date and nonapproval", () => {
  for (const patch of [{reviewer:"   TAYLOR draft "},{reviewer:"TBD"},{reviewedOn:"2026-12-04"},{reviewedOn:"2026-11-31"},{decision:"changes-requested"}]) {
    has(audit(changed(x=>Object.assign(x.review,patch))),"independent-review-required");
  }
});

test("all actual lessons need one matching evidence entry", () => {
  has(audit(changed(x=>x.lessons.pop())), "missing-lesson:apply/verify");
  has(audit(changed(x=>x.lessons.push(x.lessons[0]))), "duplicate-evidence:apply/plan");
  has(audit(changed(x=>x.lessons[1].lessonId="unknown")), "unexpected-lesson:apply/unknown");
});

test("rejects off-lesson outcomes and generic or mismatched practice evidence", () => {
  has(audit(changed(x=>x.lessons[1].outcome=x.lessons[0].outcome)), "distinct-authored-outcome:apply/verify");
  has(audit(changed(x=>x.lessons[1].practice.deliverable="understand the course")), "distinct-authored-practice:apply/verify");
  has(audit(changed(x=>x.lessons[1].practice.successCheck="learn a lot")), "distinct-authored-practice:apply/verify");
});

test("rejects orphan or unlocatable claims and nonpublic URLs", () => {
  for (const patch of [{excerpt:"not part of the written lesson"},{url:"http://example.org/"},{url:"https://localhost/"},{url:"https://user:pass@example.org"},{locator:""}]) {
    has(audit(changed(x=>Object.assign(x.lessons[0].claims[0],patch))), "linked-claim-source:apply/plan");
  }
});

test("git CLI leaves legacy course alone, holds a new public edition, accepts exact sidecar", () => {
  const dir = mkdtempSync(join(tmpdir(),"providia-quality-"));
  const cmd = (args) => execFileSync("git", args,{cwd:dir,encoding:"utf8",stdio:["ignore","pipe","ignore"]}).trim();
  const save = (path, body) => writeFileSync(join(dir,path),body);
  const cli = fileURLToPath(new URL("../../scripts/qa/learn-editorial-evidence.mjs", import.meta.url));
  try {
    cmd(["init","-q"]);
    cmd(["config","user.email","test@example.com"]); cmd(["config","user.name","Evidence Fixture"]);
    mkdirSync(join(dir,"content/courses/_editorial"),{recursive:true});
    mkdirSync(join(dir,"content/courses/_drafts"),{recursive:true});
    save("content/courses/scholarship-evidence.json",JSON.stringify({...course,version:"1.0.0"}));
    cmd(["add","."]); cmd(["commit","-qm","baseline"]);
    const baseline = cmd(["rev-parse","HEAD"]);
    save("content/courses/_drafts/untouched.json","{}");
    cmd(["add","."]); cmd(["commit","-qm","draft only"]);
    const run = () => execFileSync(process.execPath,[cli,baseline],{cwd:dir,encoding:"utf8",stdio:["ignore","pipe","pipe"]});
    assert.match(run(),/checked: 0; violations: 0/);
    save("content/courses/scholarship-evidence.json",raw);
    cmd(["add","."]); cmd(["commit","-qm","major"]);
    assert.throws(run,(e)=>e.status===1 && String(e.stderr).includes("missing-or-invalid-manifest"));
    save("content/courses/_editorial/scholarship-evidence.quality.json",JSON.stringify(sample));
    cmd(["add","."]); cmd(["commit","-qm","synthetic exact review"]);
    assert.match(run(),/checked: 1; violations: 0/);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
