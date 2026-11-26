import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideSignupAccess } from '../../src/lib/auth/signup-access-policy.ts';
const verified = { country: 'NG', country_confirmed_at: '2026-11-26T12:00:00Z', signup_terms_accepted_at: '2026-11-26T12:00:00Z' };
test('migration-snapshot legacy user retains access even without country', () => {
  assert.equal(decideSignupAccess(true, null), 'legacy');
  assert.equal(decideSignupAccess(true, {country:''}), 'legacy');
});
test('new account with no confirmation is incomplete', () => {
  assert.equal(decideSignupAccess(false, null), 'incomplete');
});
test('valid authenticated confirmation is complete', () => {
  assert.equal(decideSignupAccess(false, verified), 'complete');
});
test('profile-only country without Terms cannot pass', () => {
  assert.equal(decideSignupAccess(false, { country:'NG',country_confirmed_at:verified.country_confirmed_at }), 'incomplete');
});
test('invalid or non-ISO country cannot pass', () => {
  for (const country of ['', 'ng', 'NGN', 'N G', 'NG\n', null, 123])
    assert.equal(decideSignupAccess(false, { ...verified, country }), 'incomplete');
});
test('invalid or missing server timestamps cannot pass', () => {
  for (const date of ['', 'not-a-date', null, 123]) {
    assert.equal(decideSignupAccess(false, { ...verified, country_confirmed_at:date }), 'incomplete');
    assert.equal(decideSignupAccess(false, { ...verified, signup_terms_accepted_at:date }), 'incomplete');
  }
});
