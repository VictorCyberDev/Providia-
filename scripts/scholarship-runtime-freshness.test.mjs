import assert from "node:assert/strict";
import { test } from "node:test";
import { legacyVerifiedDateUpdate, scholarshipPilotRecheckDate, scholarshipFreshnessPilotAllows } from "../src/lib/sources/managed-scholarship-freshness.mjs";

const slug="pilot-scholarship-2027";
const config={PROVIDIA_MANAGED_SCHOLARSHIP_FRESHNESS:"1",PROVIDIA_MANAGED_SCHOLARSHIP_FRESHNESS_SLUGS:slug};
const approval="2026-12-01";
const valid={managed:true,freshest_verified_at:"2026-12-03T11:14:00+00:00"};
const now=new Date("2026-12-03T13:00:00Z");
const scenario={slug, deadline:"2027-01-29", approvedCheckDate:approval, env:config, now};

test("default-off, off-list, and unhealthy pilot configuration make no privileged call", async () => {
  for (const env of [{}, { ...config, PROVIDIA_MANAGED_SCHOLARSHIP_FRESHNESS:"0" }, {...config,PROVIDIA_MANAGED_SCHOLARSHIP_FRESHNESS_SLUGS:"other"},
      {...config,PROVIDIA_MANAGED_SCHOLARSHIP_FRESHNESS_SLUGS:slug+",*,other"},
      {...config,PROVIDIA_MANAGED_SCHOLARSHIP_FRESHNESS_SLUGS:slug+","+slug},
      {...config,PROVIDIA_MANAGED_SCHOLARSHIP_FRESHNESS_SLUGS:slug+",a,b,c"}]) {
    assert.equal(scholarshipFreshnessPilotAllows(env,slug),false);
    assert.equal(await scholarshipPilotRecheckDate({...scenario,env,lookup:()=>{ assert.fail("privileged lookup not allowed"); }}),null);
  }
});

test("enabled exact cycle renders only a newer valid UTC source check", async () => {
  let calls=0;
  assert.equal(await scholarshipPilotRecheckDate({...scenario,lookup:async key=>{ calls++;assert.equal(key,slug);return [valid]; }}),"2026-12-03");
  assert.equal(calls,1);
});

test("error, absent/non-managed, stale, malformed, future or duplicate observations fail closed", async () => {
  const rejected=[null,[],[{...valid,managed:false}],[{...valid,freshest_verified_at:null}],
    [{...valid,freshest_verified_at:"2026-12-01T01:00:00Z"}],
    [{...valid,freshest_verified_at:"2026-12-03T21:00:00Z"}],
    [{...valid,freshest_verified_at:"2026-12-02T00:00:00+02:00"}],[valid,valid]];
  for (const data of rejected) assert.equal(await scholarshipPilotRecheckDate({...scenario,lookup:async()=>data}),null);
  assert.equal(await scholarshipPilotRecheckDate({...scenario,lookup:async()=>{ throw new Error("unavailable"); }}),null);
});

test("expired, cutoff-day and malformed source dates do not call the RPC", async () => {
  for (const deadline of ["2026-12-02","2026-12-03","soon",""]) {
    assert.equal(await scholarshipPilotRecheckDate({...scenario,deadline,lookup:()=>{ assert.fail("not an active programme"); }}),null);
  }
});

test("managed record never writes, while legacy date update preserves all other fields", () => {
  const form={lastVerified:approval,title:"Editorial facts",eligibility:["current enrolled students"]};
  for (const intakeBatch of ["scholarship-v1:westminster","scholarship-v1:unexpected"]) {
    assert.equal(legacyVerifiedDateUpdate({...form,intakeBatch},"2026-12-03"),null);
  }
  for (const intakeBatch of ["2026-11-20-sprint",undefined]) {
    const row={...form,intakeBatch};
    assert.deepEqual(legacyVerifiedDateUpdate(row,"2026-12-03"),{...row,lastVerified:"2026-12-03"});
    assert.equal(row.lastVerified,approval);
    assert.equal(legacyVerifiedDateUpdate(row,approval),null);
  }
});
