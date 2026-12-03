import test from "node:test";
import assert from "node:assert/strict";
import { googleContinuationDraft, verifiedCompletionDraft } from "../../src/lib/auth/verified-completion.ts";

const previous = {
  method:"email", country:"NG", countrySource:"manual", fullName:"Example Student",
  email:"learner@example.invalid", phone:"+2348012345678",
  passwordHash:"local-test-hash", level:"undergraduate",
  isAdult:false, terms:true, termsVersion:"v1.0",
  optional:{personalise:true, aiProfile:false, anonImprove:false, reminders:true},
  googleVerified:false,
};

test("email OTP recovery does not become a Google signup", () => {
  const d = verifiedCompletionDraft(previous, {email:"Learner@Example.Invalid", name:"Example Student", isGoogle:false});
  assert.equal(d.method,"email");
  assert.equal(d.googleVerified,false);
  assert.equal(d.passwordHash,"local-test-hash");
  assert.equal(d.country,"NG");
  assert.equal(d.terms,true);
  assert.equal(d.isAdult,false);
});
test("Google recovery sets true provider without retaining email password hash", () => {
  const d = verifiedCompletionDraft(previous, {email:previous.email, name:"Google Student", isGoogle:true});
  assert.equal(d.method,"google");
  assert.equal(d.googleVerified,true);
  assert.equal(d.passwordHash,null);
  assert.equal(d.fullName,"Google Student");
});
test("different signed-in user never inherits previous user's country, name or consents", () => {
  const d = verifiedCompletionDraft(previous, {email:"new@example.invalid", name:"New User", isGoogle:true});
  assert.equal(d.country,"");
  assert.equal(d.phone,"");
  assert.equal(d.fullName,"New User");
  assert.equal(d.terms,false);
  assert.deepEqual(d.optional, {personalise:false, aiProfile:false, anonImprove:false, reminders:false});
  assert.equal(d.level,"");
  assert.equal(d.passwordHash,null);
  assert.equal(d.isAdult,true);
});
test("email recovery on a different device can complete without a local password hash", () => {
  const d = verifiedCompletionDraft({...previous,passwordHash:null},
    {email:previous.email,name:"Student",isGoogle:false});
  assert.equal(d.method,"email");
  assert.equal(d.passwordHash,null);
  assert.equal(d.country,"NG");
});
test("third-party profile metadata cannot replace email identity or duplicate optional choices", () => {
  const d = verifiedCompletionDraft(previous, {email:previous.email,name:"",isGoogle:false});
  assert.equal(d.fullName,"Example Student");
  assert.notEqual(d.optional,previous.optional);
  d.optional.reminders=false;
  assert.equal(previous.optional.reminders,true);
});

test("a previously accepted older Terms version cannot be silently accepted again", () => {
  const d = verifiedCompletionDraft({...previous, termsVersion:"v0.9"}, {email:previous.email,name:"Student",isGoogle:false});
  assert.equal(d.terms,false);
  assert.equal(d.termsVersion,"v1.0");
});

test("a Google account switch starts without another learner’s country or choices", () => {
  const old = { ...previous, method: "google" };
  const d = googleContinuationDraft(old, { email: "other@example.invalid", name: "Other Learner" });
  assert.equal(d.country, "");
  assert.equal(d.terms, false);
  assert.equal(d.phone, "");
  assert.deepEqual(d.optional, { personalise: false, aiProfile: false, anonImprove: false, reminders: false });
});

test("Google can use a manually picked country from a draft with no account yet", () => {
  const unbound = { ...previous, email: "", countrySource: "manual" };
  const d = googleContinuationDraft(unbound, { email: "new@example.invalid", name: "New Learner" });
  assert.equal(d.country, "NG");
  assert.equal(d.terms, false);
  assert.equal(d.phone, "");
  const inferred = googleContinuationDraft({ ...unbound, countrySource: "ip" }, { email: "new@example.invalid", name: "" });
  assert.equal(inferred.country, "");
});
