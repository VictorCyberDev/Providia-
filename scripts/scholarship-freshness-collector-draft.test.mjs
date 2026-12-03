import assert from "node:assert/strict";
import { test } from "node:test";
import { planCatalogueRecheck } from "./scholarship-freshness-collector-draft.mjs";

const date="2026-12-03";
const sealed={intakeBatch:"scholarship-v1:test",lastVerified:"2026-12-01",eligibility:"current students",deadline:"2027-01-29"};
test("accepted managed observation projects fresh date without sending a record update", () => {
 const accepted=planCatalogueRecheck(sealed,date,{managed:true,freshest_verified_at:"2026-12-03T11:14:00+00:00"});
 assert.deepEqual(accepted,{kind:"project_freshness",writeRecord:false,displayDate:date,observedAt:"2026-12-03T11:14:00+00:00"});
 assert.equal(sealed.lastVerified,"2026-12-01");
 assert.equal(sealed.eligibility,"current students");
});
test("unknown, stale or wrong-rollout provenance never grants a write", () => {
 for (const row of [null,{managed:true,freshest_verified_at:null},{managed:false,freshest_verified_at:"2026-12-03T11:00:00Z"},
                   {managed:true,freshest_verified_at:"2026-12-02T11:00:00Z"},{managed:true,freshest_verified_at:"2026-12-04T11:00:00Z"}]) {
  assert.deepEqual(planCatalogueRecheck(sealed,date,row),{kind:"hold_managed",writeRecord:false});
 }
});
test("legacy records still update only lastVerified; same-day returns no change", () => {
 const legacy={intakeBatch:"2026-11-20-sprint",lastVerified:"2026-12-01",eligibility:"original"};
 assert.deepEqual(planCatalogueRecheck(legacy,date,null),{kind:"legacy_write",writeRecord:true,record:{...legacy,lastVerified:date}});
 assert.deepEqual(planCatalogueRecheck({...legacy,lastVerified:date},date,null),{kind:"no_change"});
});
test("server-reported managed rows cannot fall back to legacy writes", () => {
 assert.deepEqual(planCatalogueRecheck({lastVerified:"old"},date,{managed:true}),{kind:"hold_managed",writeRecord:false});
});
