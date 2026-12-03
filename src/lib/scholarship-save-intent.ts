export const SCHOLARSHIP_SAVE_INTENT_KEY = "pv:scholarship-save-intent:v1";
export const SCHOLARSHIP_SAVE_INTENT_MS = 30 * 60_000;
export const SCHOLARSHIP_SAVE_PILOT = process.env.NEXT_PUBLIC_SCHOLARSHIP_SAVE_PILOT !== "0";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type SaveIntent = { slug: string; expiresAt: number; fromSignup: boolean; consentedStart?: true };
const slugValid = (slug: unknown): slug is string =>
  typeof slug === "string" && /^[a-z0-9](?:[a-z0-9-]{0,158}[a-z0-9])?$/.test(slug);

export function scholarshipAppPath(slug: string): string {
  return slugValid(slug) ? `/app/s/${slug}` : "/app/explore";
}

export function readSaveIntent(storage: Store, now = Date.now()): SaveIntent | null {
  try {
    const raw = storage.getItem(SCHOLARSHIP_SAVE_INTENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SaveIntent> | null;
    if (!parsed || !slugValid(parsed.slug) || typeof parsed.fromSignup !== "boolean" || typeof parsed.expiresAt !== "number"
        || !Number.isSafeInteger(parsed.expiresAt) || parsed.expiresAt <= now || parsed.expiresAt > now + SCHOLARSHIP_SAVE_INTENT_MS) return null;
    return { slug: parsed.slug, expiresAt: parsed.expiresAt, fromSignup: parsed.fromSignup,
      ...(parsed.fromSignup && parsed.consentedStart === true ? { consentedStart: true } : {}),
    };
  } catch {
    return null;
  }
}

export function storeSaveIntent(storage: Store, slug: string, fromSignup: boolean, now = Date.now(), consentedStart = false): boolean {
  if (!slugValid(slug)) return false;
  try {
    storage.setItem(SCHOLARSHIP_SAVE_INTENT_KEY, JSON.stringify({ slug, fromSignup, expiresAt: now + SCHOLARSHIP_SAVE_INTENT_MS,
      ...(fromSignup && consentedStart ? { consentedStart: true } : {}),
    }));
    return true;
  } catch {
    return false;
  }
}

export function consumeSaveIntent(storage: Store, slug?: string, now = Date.now()): SaveIntent | null {
  try {
    const intent = readSaveIntent(storage, now);
    if (slug && intent?.slug !== slug) return null;
    storage.removeItem(SCHOLARSHIP_SAVE_INTENT_KEY);
    return intent;
  } catch {
    return null;
  }
}

/** Same-tab consent qualification is separate from functional save state. */
export function beginScholarshipSave(
  storage: Store, slug: string, fromSignup: boolean, consent: boolean, now = Date.now(),
): { changed: boolean; trackStart: boolean } {
  const previous = readSaveIntent(storage, now);
  const shouldTrack = fromSignup && consent;
  if (previous?.slug === slug && previous.fromSignup === fromSignup) {
    if (Boolean(previous.consentedStart) === shouldTrack) return { changed: false, trackStart: false };
    if (!shouldTrack) {
      // A repeated CTA following withdrawal may keep the functional return path,
      // never the earlier permission to attribute an analytics completion.
      try {
        storage.setItem(SCHOLARSHIP_SAVE_INTENT_KEY, JSON.stringify({ slug, fromSignup, expiresAt: previous.expiresAt }));
        return { changed: true, trackStart: false };
      } catch { return { changed: false, trackStart: false }; }
    }
  }
  const changed = storeSaveIntent(storage, slug, fromSignup, now, shouldTrack);
  return { changed, trackStart: changed && shouldTrack };
}

export function finishScholarshipSave(
  storage: Store, slug: string, consent: boolean, now = Date.now(),
): { consumed: boolean; trackComplete: boolean } {
  const intent = consumeSaveIntent(storage, slug, now);
  return { consumed: Boolean(intent), trackComplete: Boolean(intent?.consentedStart) && consent };
}
