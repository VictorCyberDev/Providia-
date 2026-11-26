import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { join } from "node:path";

const root = process.cwd();
const file = (path) => readFileSync(join(root,path),"utf8");
const src = file("src/data/institutions-global.ts");
const raw = src.slice(src.indexOf("= [") + 2).trim().replace(/;\s*$/, "");
const institutions = JSON.parse(raw);
const countries = ["AU","CA","CN","DE","GB","GH","IN","PK","US","ZA"];

test("all 350 global universities retain their identity and country split", () => {
  assert.equal(institutions.length,350);
  assert.equal(new Set(institutions.map(x => x.country+":"+x.institution.toLowerCase())).size,350);
  for(const country of countries){
    assert.equal(institutions.filter(x=>x.country===country).length,35);
  }
  assert.ok(institutions.every(x=>x.institution && x.website));
});

test("the global stationery library still excludes unauthorized institution crests", () => {
  const global = file("src/data/letterheads-global.ts");
  assert.match(global,/GLOBAL_LETTERHEADS: Letterhead\[\] = \[\]/);
  const cfg = file("src/lib/global-university-document-support.ts");
  assert.match(cfg,/officialStationeryAuthorized: false/);
  assert.match(cfg,/permissionStatus: "not-documented"/);
  assert.match(cfg,/draftSupported: true/);
  assert.match(cfg,/GLOBAL_INSTITUTIONS\.map/);
});

test("student-facing directory includes 350 choices and never calls them issued stationery",()=>{
  const page = file("src/app/(web)/university-document-templates/page.tsx");
  const component = file("src/components/web/GlobalUniversityDocumentDirectory.tsx");
  assert.match(page,/GlobalUniversityDocumentDirectory/);
  assert.match(page,/not university-issued stationery/i);
  assert.match(component,/Showing \{list\.length\} of 350 universities/);
  assert.match(component,/Not university-issued stationery/);
  assert.match(component,/Institution website/);
  assert.match(component,/universityDraftToolPath\(entry\)/);
});

test("international publication is blocked without documented human-reviewed rights", () => {
  const auth = file("src/lib/international-letterhead-authorization.ts");
  const api = file("src/app/api/letterheads/route.ts");
  const server = file("src/lib/letterheads-server.ts");
  const admin = file("src/components/admin/LetterheadsAdmin.tsx");
  assert.match(auth,/stationeryAuthorization !== "approved"/);
  assert.match(auth,/authorizationEvidenceUrl/);
  assert.match(auth,/authorizationReviewedBy/);
  assert.match(api,/isInternationalStationeryAuthorized\(lh\)/);
  assert.match(server,/filter\(isInternationalStationeryAuthorized\)/);
  assert.match(admin,/Written authorization evidence URL/);
});

test("print exports keep visible disclaimer even for named global university",()=>{
  const letter = file("src/components/letters/LetterDocument.tsx");
  assert.match(letter,/unofficial-draft-notice/);
  assert.match(letter,/not issued or endorsed by a university/);
  assert.match(letter,/independent-school-context/);
  assert.match(letter,/not issuing university stationery/);
});

test("directory is linked from site footer and listed in public sitemap",()=>{
  assert.match(file("src/components/web/SiteFooter.tsx"),/\/university-document-templates/);
  assert.match(file("src/lib/search/sitemaps.ts"),/\/university-document-templates/);
});
