import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateCountryConfirmation, needsGoogleCompletion, persistCountryConfirmation, confirmationTimestamps } from '../../src/lib/auth/country-policy.ts';
const countries = ['NG', 'GB', 'US', 'CA', 'GH'];
test('manual selected supported country and affirmative terms pass', () => {
  assert.deepEqual(validateCountryConfirmation({country:'NG',countrySource:'manual',terms:true},countries),{ok:true,country:'NG'});
});
test('IP suggestion cannot become confirmation', () => {
  assert.deepEqual(validateCountryConfirmation({country:'NG',countrySource:'ip',terms:true},countries),{ok:false,reason:'unconfirmed-country'});
});
test('empty, unknown, lowercase and non-ISO countries are rejected', () => {
  for (const country of ['', 'ZZ', 'ng', 'NGN', 'US\n', undefined, null]) {
    assert.equal(validateCountryConfirmation({country,countrySource:'manual',terms:true},countries).ok,false);
  }
});
test('explicit terms required, optional marketing never required', () => {
  assert.deepEqual(validateCountryConfirmation({country:'GH',countrySource:'manual',terms:false},countries),{ok:false,reason:'terms-required'});
  assert.equal(validateCountryConfirmation({country:'GH',countrySource:'manual',terms:true},countries).ok,true);
});
test('new Google profile cannot be completed by auth account creation alone', () => {
  assert.equal(needsGoogleCompletion(null,false),true);
  assert.equal(needsGoogleCompletion({country:'NG'},false),true);
  assert.equal(needsGoogleCompletion({country:'NG',country_confirmed_at:'2026-11-23',signup_terms_accepted_at:'2026-11-23'},false),false);
});
test('legacy-account restoration does not lock out existing accounts', () => {
  assert.equal(needsGoogleCompletion({country:''},true),false);
});

test('durable boundary never writes an IP guess or missing Terms', async () => {
  const writes = [];
  const write = async (country) => { writes.push(country); return true; };
  assert.deepEqual(await persistCountryConfirmation({country:'NG',countrySource:'ip',terms:true}, countries, write), {ok:false,reason:'unconfirmed-country'});
  assert.deepEqual(await persistCountryConfirmation({country:'NG',countrySource:'manual',terms:false}, countries, write), {ok:false,reason:'terms-required'});
  assert.deepEqual(writes, []);
});
test('durable boundary writes exactly one supported country', async () => {
  const writes = [];
  const output = await persistCountryConfirmation({country:'GB',countrySource:'manual',terms:true}, countries, async code => {writes.push(code); return true;});
  assert.deepEqual(output, {ok:true,country:'GB'});
  assert.deepEqual(writes, ['GB']);
});
test('database failure never yields signup completion', async () => {
  const out = await persistCountryConfirmation({country:'NG',countrySource:'manual',terms:true}, countries, async () => { throw new Error('down'); });
  assert.deepEqual(out, {ok:false,reason:'unavailable'});
});

test('retry of same country preserves original country and Terms confirmation dates', () => {
  const first = { country: 'NG', country_confirmed_at: '2026-11-23T09:00:00Z', signup_terms_accepted_at: '2026-11-23T09:00:00Z' };
  assert.deepEqual(confirmationTimestamps(first, 'NG', '2026-11-23T10:00:00Z'), {
    country_confirmed_at: '2026-11-23T09:00:00Z', signup_terms_accepted_at: '2026-11-23T09:00:00Z'
  });
});
test('a deliberate country change never erases earlier Terms acceptance', () => {
  const first = { country: 'NG', country_confirmed_at: '2026-11-23T09:00:00Z', signup_terms_accepted_at: '2026-11-23T08:00:00Z' };
  assert.deepEqual(confirmationTimestamps(first, 'GH', '2026-11-24T10:00:00Z'), {
    country_confirmed_at: '2026-11-24T10:00:00Z', signup_terms_accepted_at: '2026-11-23T08:00:00Z'
  });
});
test('first verified signup writes fresh server timestamps', () => {
  assert.deepEqual(confirmationTimestamps(null, 'NG', '2026-11-23T10:00:00Z'), {
    country_confirmed_at: '2026-11-23T10:00:00Z', signup_terms_accepted_at: '2026-11-23T10:00:00Z'
  });
});

test('verified completion does not record a missing or stale Terms revision', async () => {
  const writes = [];
  const write = async (country) => { writes.push(country); return true; };
  for (const termsVersion of [undefined, 'v0.9']) {
    const result = await persistCountryConfirmation({ country: 'NG', countrySource: 'manual', terms: true, termsVersion }, countries, write, 'v1.0');
    assert.deepEqual(result, { ok: false, reason: 'terms-version-changed' });
  }
  assert.deepEqual(writes, []);
  const accepted = await persistCountryConfirmation({ country: 'NG', countrySource: 'manual', terms: true, termsVersion: 'v1.0' }, countries, write, 'v1.0');
  assert.deepEqual(accepted, { ok: true, country: 'NG' });
  assert.deepEqual(writes, ['NG']);
});
