"use strict";
const assert = require("node:assert/strict");
// Offline policy model. Callers must verify the actual official bytes, graph, actor and seal.
const goodDate = (s) => typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const time = (s) => typeof s === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(s) &&
  goodDate(s.slice(0,10)) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().replace(".000Z","Z") === s.replace(".000Z","Z");
const yyyy = (utc) => utc.slice(0, 10);
const hex = (x) => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
const eq = (a, b) => a === b;
function evaluate(r) {
  const h = new Set();
  const proof = r?.opening;
  const deadline = r?.deadline;
  if (!r || typeof r !== "object") return { disposition: "held", reasons: ["shape"], proposedFacts: null, publishable: false };
  const nowOk = time(r.nowUtc);
  const day = nowOk ? yyyy(r.nowUtc) : "";
  const clock = (utc) => nowOk && time(utc) && yyyy(utc) === day && Date.parse(utc) <= Date.parse(r.nowUtc);
  if (!nowOk || !goodDate(deadline?.date) || deadline.date <= day) h.add("deadline-window");
  // Preserve date precision, do not reinterpret a proof's publication time as a deadline time or zone.
  if (deadline?.precision !== "date-only" || deadline.time != null || deadline.timeZone != null || deadline.instant != null)
    h.add("date-precision");
  if (!r.cycleId || typeof r.cycleId !== "string") h.add("cycle-identity");
  const seal = r.approval;
  if (!seal?.actor || seal.authorizedActor !== true || !clock(seal?.atUtc) || !hex(r.reviewDigest) ||
      seal.digest !== r.reviewDigest || !clock(r.catalogueCheckedAt) || !hex(r.catalogueDigest) ||
      Date.parse(r.catalogueCheckedAt) > Date.parse(seal.atUtc))
    h.add("same-day-review");
  const obs = Array.isArray(r.observations) ? r.observations : [];
  const evidenceOk = obs.length >= 2 && obs.length <= 4 && new Set(obs.map(o=>o?.sourceKey)).size === obs.length &&
    obs.every((o) => o?.sourceKey && clock(o.atUtc) && o.status === 200 && o.sourceHealth === "active" &&
      o.trustedOfficialIdentity === true && o.cycleId === r.cycleId && o.deadlineDate === deadline?.date && hex(o.sha256) &&
      (!time(seal?.atUtc) || Date.parse(o.atUtc) <= Date.parse(seal.atUtc)));
  if (!evidenceOk) h.add("fresh-same-cycle-evidence");
  const contradiction = obs.some(o => o?.state === "closed" || o?.state === "not-yet-open" ||
    o?.state === "suspended" || o?.opensOn != null);
  if (proof?.kind !== "unknown-explicitly-open" || Object.hasOwn(r, "opensOn") || Object.hasOwn(proof, "date"))
    h.add("unknown-opening-representation");
  if (!goodDate(proof?.sponsorIssuedOn) || proof.sponsorIssuedOn > day ||
      (goodDate(deadline?.date) && proof.sponsorIssuedOn > deadline.date)) h.add("undated-or-future-assertion");
  const firstParty = obs.find(o => o?.sourceKey === proof?.noticeSourceKey);
  const intake = obs.find(o => o?.sourceKey === proof?.intakeSourceKey);
  if (!firstParty || !intake || firstParty.sourceKey === intake.sourceKey ||
      firstParty.kind !== "sponsor-current-notice" || firstParty.state !== "accepting-applications" ||
      firstParty.sponsorIssuedOn !== proof.sponsorIssuedOn ||
      intake.kind !== "official-current-intake" || intake.state !== "accepting-applications" ||
      intake.routeGatePassed !== true || contradiction)
    h.add("explicit-current-open-proof");
  const eligible = h.size === 0;
  return { disposition: eligible ? "can-enter-authorized-review" : "held", reasons: [...h],
    proposedFacts: eligible ? { status: "open", deadline: { date: deadline.date, precision: "date-only" },
      openingPrecision: "not-published" } : null, publishable: false };
}
function test() {
  const a = "2026-12-04T01:00:00Z", checked = "2026-12-04T01:02:00Z", approval = "2026-12-04T01:03:00Z",
    now = "2026-12-04T01:04:00Z", issued = "2026-11-30", close = "2027-01-08", cycle = "cycle:fictional-2027";
  const digest = "a".repeat(64);
  const obs = { atUtc:a, status:200, sourceHealth:"active", trustedOfficialIdentity:true,
    cycleId:cycle, deadlineDate:close, sha256:"b".repeat(64), state:"accepting-applications" };
  const notice = { ...obs, sourceKey:"official-notice", kind:"sponsor-current-notice", sponsorIssuedOn:issued };
  const intake = { ...obs, sourceKey:"official-intake", kind:"official-current-intake", routeGatePassed:true };
  const ok = { cycleId:cycle, nowUtc:now, opening:{kind:"unknown-explicitly-open", sponsorIssuedOn:issued,
    noticeSourceKey:notice.sourceKey, intakeSourceKey:intake.sourceKey},
    deadline:{date:close,precision:"date-only"}, observations:[notice,intake], reviewDigest:digest,
    approval:{actor:"authorized synthetic reviewer", authorizedActor:true, atUtc:approval, digest},
    catalogueCheckedAt:checked, catalogueDigest:"c".repeat(64) };
  let pass=0;
  const fail=(input, reason)=>{
    const x=evaluate(input); assert.equal(x.disposition,"held"); assert.ok(x.reasons.includes(reason),JSON.stringify(x));
    assert.equal(x.proposedFacts,null); assert.equal(x.publishable,false); pass++;
  };
  const checkedOk=evaluate(ok); assert.equal(checkedOk.disposition,"can-enter-authorized-review");
  assert.deepEqual(checkedOk.proposedFacts,{status:"open",deadline:{date:close,precision:"date-only"},openingPrecision:"not-published"});
  assert.equal(checkedOk.publishable,false); pass++;
  fail({...ok,opensOn:issued},"unknown-opening-representation");
  fail({...ok,opensOn:undefined},"unknown-opening-representation");
  fail({...ok,opening:{...ok.opening,date:yyyy(a)}},"unknown-opening-representation");
  fail({...ok,opening:{...ok.opening,sponsorIssuedOn:null}},"undated-or-future-assertion");
  fail({...ok,opening:{...ok.opening,sponsorIssuedOn:"2026-12-05"}},"undated-or-future-assertion");
  fail({...ok,opening:{...ok.opening,sponsorIssuedOn:"2026-11-31"}},"undated-or-future-assertion");
  fail({...ok,deadline:{...ok.deadline,date:"2026-11-27"}},"deadline-window");
  fail({...ok,deadline:{...ok.deadline,date:"2026-12-04"}},"deadline-window");
  fail({...ok,deadline:{...ok.deadline,instant:close+"T23:59:59Z"}},"date-precision");
  fail({...ok,observations:[notice,{...intake,atUtc:"2026-12-03T01:00:00Z"}]},"fresh-same-cycle-evidence");
  fail({...ok,observations:[notice,{...intake,atUtc:"2026-12-04T01:05:00Z"}]},"fresh-same-cycle-evidence");
  fail({...ok,observations:[notice,{...intake,atUtc:"2026-12-04T01:04:00Z"}]},"fresh-same-cycle-evidence");
  fail({...ok,observations:[notice,{...intake,status:403}]},"fresh-same-cycle-evidence");
  fail({...ok,observations:[notice,{...intake,sha256:null}]},"fresh-same-cycle-evidence");
  fail({...ok,observations:[notice,{...intake,cycleId:"old"}]},"fresh-same-cycle-evidence");
  fail({...ok,observations:[notice,{...intake,deadlineDate:"2027-01-09"}]},"fresh-same-cycle-evidence");
  fail({...ok,observations:[notice,{...intake,sourceHealth:"retired"}]},"fresh-same-cycle-evidence");
  fail({...ok,observations:[notice,notice]},"fresh-same-cycle-evidence");
  fail({...ok,observations:[notice,{...intake,state:"closed"}]},"explicit-current-open-proof");
  fail({...ok,observations:[notice,{...intake,opensOn:"2026-12-05"}]},"explicit-current-open-proof");
  fail({...ok,observations:[{...notice,state:"announcement-only"},intake]},"explicit-current-open-proof");
  fail({...ok,observations:[notice,{...intake,routeGatePassed:false}]},"explicit-current-open-proof");
  fail({...ok,approval:{...ok.approval,digest:"d".repeat(64)}},"same-day-review");
  fail({...ok,approval:{...ok.approval,atUtc:"2026-12-03T01:03:00Z"}},"same-day-review");
  fail({...ok,approval:{...ok.approval,atUtc:"2026-12-04T01:05:00Z"}},"same-day-review");
  fail({...ok,approval:{...ok.approval,authorizedActor:false}},"same-day-review");
  fail({...ok,catalogueCheckedAt:"2026-12-03T01:02:00Z"},"same-day-review");
  fail({...ok,catalogueCheckedAt:"2026-12-04T01:03:30Z"},"same-day-review");
  fail({...ok,observations:[notice,intake,{...intake,sourceKey:"official-correction",state:"suspended"}]},"explicit-current-open-proof");
  return pass;
}
module.exports = { evaluate, test };
if (require.main === module) console.log(test() + " synthetic opening-policy checks passed.");
