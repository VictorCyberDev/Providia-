import assert from "node:assert/strict";
import { test } from "@playwright/test";
import { consumeSaveIntent, readSaveIntent, SCHOLARSHIP_SAVE_INTENT_KEY, SCHOLARSHIP_SAVE_INTENT_MS, scholarshipAppPath, storeSaveIntent } from "../../src/lib/scholarship-save-intent";

const slug = "example-scholarship-2027";
const now = 1_800_000_000_000;
const memory = () => {
  const values = new Map();
  return { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => values.set(k, v), removeItem: (k: string) => values.delete(k) };
};

test("an explicit save intent is bound to a valid same-origin scholarship path", () => {
  assert.equal(scholarshipAppPath(slug), "/app/s/example-scholarship-2027");
  for (const bad of ["", "../login", "good?admin", "%2f%2fexample.org", "a".repeat(161), "https://outside.example"]) {
    assert.equal(scholarshipAppPath(bad), "/app/explore");
    assert.equal(storeSaveIntent(memory(), bad, true, now), false);
  }
});
test("the latest intended listing wins and cannot be consumed by a different save", () => {
  const storage = memory();
  assert.equal(storeSaveIntent(storage, slug, true, now), true);
  assert.equal(storeSaveIntent(storage, "replacement-award", true, now), true);
  assert.equal(consumeSaveIntent(storage, slug, now), null);
  assert.equal(readSaveIntent(storage, now)?.slug, "replacement-award");
});
test("a matching save consumes the intent once", () => {
  const storage = memory();
  storeSaveIntent(storage, slug, true, now);
  assert.deepEqual(consumeSaveIntent(storage, slug, now), { slug, fromSignup: true, expiresAt: now + SCHOLARSHIP_SAVE_INTENT_MS });
  assert.equal(consumeSaveIntent(storage, slug, now), null);
});
test("intents expire, and malformed or future-dated records are ignored", () => {
  const storage = memory();
  storeSaveIntent(storage, slug, true, now);
  assert.equal(readSaveIntent(storage, now + SCHOLARSHIP_SAVE_INTENT_MS), null);
  for (const value of ["{", "null", "[]", JSON.stringify({ slug, fromSignup: true, expiresAt: now + 10 * SCHOLARSHIP_SAVE_INTENT_MS })]) {
    storage.setItem(SCHOLARSHIP_SAVE_INTENT_KEY, value);
    assert.equal(readSaveIntent(storage, now), null);
  }
});
test("blocked browser storage never blocks a visit or throws", () => {
  const denied = () => { throw new Error("Storage not available"); };
  const storage = { getItem: denied, setItem: denied, removeItem: denied };
  assert.equal(storeSaveIntent(storage, slug, true, now), false);
  assert.equal(readSaveIntent(storage, now), null);
  assert.equal(consumeSaveIntent(storage, slug, now), null);
});
