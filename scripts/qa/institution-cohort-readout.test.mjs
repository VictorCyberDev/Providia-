import test from "node:test";
import assert from "node:assert/strict";
import { prepareInstitutionReadout as readout } from "./institution-cohort-readout.mjs";

const eligible = {
  scope: "whole-cohort", previousReleaseCount: 0, overlapsPreviousRelease: false,
  analyticsConsentEnforced: true, exactExternalCampaignMatch: true,
  persistedExplicitSaveMatchedInSameSession: true,
  startUtc: "2026-12-03", endUtcExclusive: "2026-12-31", observedThroughUtc: "2027-01-01",
  consentedEligibleSessions: 24, sessionsWithVerifiedFirstSave: 8
};
const hold = {status:"suppressed"};
test("eligible closed pilot discloses an interval, not counts or identifiers", () => {
  assert.deepEqual(readout({...eligible,cohortCode:"private-fixture"}),{status:"ready-for-private-review",rateBand:"25-to-under-50%"});
});
test("neither a small success cell nor a small complement can be exposed", () => {
  for(const n of [0,4,20,24,25,-1,1.5,NaN]) assert.deepEqual(readout({...eligible,sessionsWithVerifiedFirstSave:n}),hold);
  assert.deepEqual(readout({...eligible,consentedEligibleSessions:10,sessionsWithVerifiedFirstSave:5}),{status:"ready-for-private-review",rateBand:"50-to-under-75%"});
});
test("early, shortened, malformed and overlapping reports are suppressed", () => {
  for(const patch of [{observedThroughUtc:"2026-12-30"},{observedThroughUtc:"2026-12-31"},{endUtcExclusive:"2026-12-30"},{startUtc:"2026-11-31"},
    {scope:"breakdown"},{previousReleaseCount:1},{overlapsPreviousRelease:true},{overlapsPreviousRelease:undefined}])
    assert.deepEqual(readout({...eligible,...patch}),hold);
});
test("unknown or inferred attribution is never substituted for consented observations", () => {
  for(const patch of [{analyticsConsentEnforced:false},{exactExternalCampaignMatch:false},{persistedExplicitSaveMatchedInSameSession:false},
    {consentedEligibleSessions:null},{sessionsWithVerifiedFirstSave:null},{consentedEligibleSessions:"24"}])
    assert.deepEqual(readout({...eligible,...patch}),hold);
  assert.deepEqual(readout(null),hold);
});
