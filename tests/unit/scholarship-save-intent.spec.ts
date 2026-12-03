import assert from "node:assert/strict";
import { test } from "@playwright/test";
import { beginScholarshipSave, finishScholarshipSave, consumeSaveIntent, readSaveIntent, SCHOLARSHIP_SAVE_INTENT_KEY, SCHOLARSHIP_SAVE_INTENT_MS, scholarshipAppPath, storeSaveIntent } from "../../src/lib/scholarship-save-intent";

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

test("consent at the explicit start and save is required; opt-in at completion is not a start", () => {
  const stored = memory();
  assert.deepEqual(beginScholarshipSave(stored, slug, true, false, now), { changed: true, trackStart: false });
  assert.deepEqual(finishScholarshipSave(stored, slug, true, now), { consumed: true, trackComplete: false });
  assert.equal(beginScholarshipSave(stored, slug, true, true, now).trackStart, true);
  assert.deepEqual(finishScholarshipSave(stored, slug, false, now), { consumed: true, trackComplete: false });
  assert.equal(beginScholarshipSave(stored, slug, false, true, now).trackStart, false);
  assert.equal(finishScholarshipSave(stored, slug, true, now).trackComplete, false);
});

test("repeat CTA cannot double count or extend TTL; a different listing replaces it", () => {
  const stored = memory();
  assert.equal(beginScholarshipSave(stored, slug, true, true, now).trackStart, true);
  assert.deepEqual(beginScholarshipSave(stored, slug, true, true, now + 2000), { changed: false, trackStart: false });
  assert.equal(readSaveIntent(stored, now + 2000)?.expiresAt, now + SCHOLARSHIP_SAVE_INTENT_MS);
  assert.deepEqual(finishScholarshipSave(stored, "wrong-award", true, now), { consumed: false, trackComplete: false });
  assert.deepEqual(finishScholarshipSave(stored, slug, true, now + SCHOLARSHIP_SAVE_INTENT_MS), { consumed: false, trackComplete: false });
  assert.equal(beginScholarshipSave(stored, "new-award", true, true, now + SCHOLARSHIP_SAVE_INTENT_MS).trackStart, true);
  assert.deepEqual(finishScholarshipSave(stored, "new-award", true, now + SCHOLARSHIP_SAVE_INTENT_MS), { consumed: true, trackComplete: true });
  assert.deepEqual(finishScholarshipSave(stored, "new-award", true, now + SCHOLARSHIP_SAVE_INTENT_MS), { consumed: false, trackComplete: false });
});

test("legacy markers still resume without claiming a previously measured start", () => {
  const stored = memory();
  storeSaveIntent(stored, slug, true, now);
  assert.equal(readSaveIntent(stored, now)?.slug, slug);
  assert.deepEqual(finishScholarshipSave(stored, slug, true, now), { consumed: true, trackComplete: false });
  beginScholarshipSave(stored, slug, true, true, now);
  assert.equal(beginScholarshipSave(stored, slug, true, false, now + 1000).trackStart, false);
  assert.equal(finishScholarshipSave(stored, slug, true, now + 2000).trackComplete, false);
});
