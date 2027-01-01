export const SCHOLARSHIP_SAVE_INTENT_KEY = "pv:scholarship-save-intent:v1";
export const SCHOLARSHIP_SAVE_INTENT_MS = 30 * 60_000;
export const SCHOLARSHIP_SAVE_PILOT = process.env.NEXT_PUBLIC_SCHOLARSHIP_SAVE_PILOT !== "0";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type SaveIntent = { slug: string; expiresAt: number; fromSignup: boolean };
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
    return { slug: parsed.slug, expiresAt: parsed.expiresAt, fromSignup: parsed.fromSignup };
  } catch {
    return null;
  }
}

export function storeSaveIntent(storage: Store, slug: string, fromSignup: boolean, now = Date.now()): boolean {
  if (!slugValid(slug)) return false;
  try {
    storage.setItem(SCHOLARSHIP_SAVE_INTENT_KEY, JSON.stringify({ slug, fromSignup, expiresAt: now + SCHOLARSHIP_SAVE_INTENT_MS }));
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
