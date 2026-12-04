import test from "node:test";
import assert from "node:assert/strict";
import { optionalAnalyticsAllowed, privacySafeSearchTopic } from "../../src/lib/analytics-privacy.ts";

test("optional analytics off before consent", () => {
  for (const c of [undefined, null, {}, {analytics:false}, {analytics:"true"}])
    assert.equal(optionalAnalyticsAllowed(c),false);
});
test("only affirmative analytics consent allows collection", () => {
  assert.equal(optionalAnalyticsAllowed({analytics:true,marketing:false,advertising:false}),true);
});
test("search terms reduced to fixed topic labels", () => {
  assert.equal(privacySafeSearchTopic("funding opportunities for university"),"topic:scholarships");
  assert.equal(privacySafeSearchTopic("Excel formulas"),"topic:data");
  assert.equal(privacySafeSearchTopic("can't choose a plan"),null);
});
test("unknown and sensitive text never leaves as raw term", () => {
  assert.equal(privacySafeSearchTopic("my HIV results and scholarship +234123456789"),"topic:scholarships");
  assert.equal(privacySafeSearchTopic("my account password abc123!"),null);
  assert.equal(privacySafeSearchTopic("victor@example.com"),null);
});
test("only allowlisted category tokens, not arbitrary free text", () => {
  const candidate=privacySafeSearchTopic("job search for user abc555");
  assert.equal(candidate,"topic:career");
  assert.equal(candidate?.includes("abc555"),false);
});
