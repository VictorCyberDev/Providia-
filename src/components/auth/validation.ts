import { z } from "zod";
import { AsYouType, getExampleNumber, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";
import examples from "libphonenumber-js/mobile/examples";
import { countryOption } from "./countries";

/* ---------- Email ---------- */

const COMMON_DOMAINS = ["gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com", "live.com", "ymail.com", "aol.com", "proton.me", "protonmail.com"];
const DISPOSABLE = new Set([
  "mailinator.com", "10minutemail.com", "guerrillamail.com", "tempmail.com", "temp-mail.org", "yopmail.com", "trashmail.com", "getnada.com",
  "sharklasers.com", "dispostable.com", "maildrop.cc", "throwawaymail.com", "fakeinbox.com", "mintemail.com", "tempmail.net", "emailondeck.com", "mohmal.com",
]);

function distance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i]![j] = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length]![b.length]!;
}

/** "Did you mean gmail.com?" — returns the suggested full email, or null. */
export function emailTypo(email: string): { domain: string; fixed: string } | null {
  const m = email.trim().toLowerCase().match(/^([^\s@]+)@([^\s@]+)$/);
  if (!m) return null;
  const [, local, domain] = m as unknown as [string, string, string];
  if (COMMON_DOMAINS.includes(domain)) return null;
  let best: string | null = null;
  let bestD = 3;
  for (const d of COMMON_DOMAINS) {
    const dd = distance(domain, d);
    if (dd < bestD) {
      best = d;
      bestD = dd;
    }
  }
  // gmail.co / gmial.com / gmail.con → one or two edits away.
  return best && bestD <= 2 && bestD > 0 ? { domain: best, fixed: `${local}@${best}` } : null;
}

export const isDisposable = (email: string) => DISPOSABLE.has(email.trim().toLowerCase().split("@")[1] ?? "");

export const emailSchema = z
  .string()
  .trim()
  .min(1, "Enter your email. We send your login codes here.")
  .pipe(z.email("That email doesn’t look complete. Check for a missing @ or dot."))
  .refine((e) => !isDisposable(e), "That looks like a temporary inbox. We send your login codes here, so please use an email you’ll keep.");

export const nameSchema = z.string().trim().min(2, "Enter your full name as it appears on your documents.").max(80, "That’s longer than we can store. Try a shorter form of your name.");

/* ---------- Password ---------- */

const COMMON_PW = new Set(["password", "password1", "12345678", "123456789", "qwerty123", "iloveyou", "11111111", "abc12345", "password123", "00000000", "providia"]);

export interface Strength {
  score: 0 | 1 | 2 | 3 | 4;
  label: "Too short" | "Weak" | "Okay" | "Good" | "Strong";
  advice: string | null;
}

export function passwordStrength(pw: string, personal: string[] = []): Strength {
  if (!pw) return { score: 0, label: "Too short", advice: null };
  if (pw.length < 8) return { score: 0, label: "Too short", advice: "Use at least 8 characters. 3–4 random words work well." };
  const lower = pw.toLowerCase();
  if (COMMON_PW.has(lower)) return { score: 1, label: "Weak", advice: "That’s one of the most common passwords. Try 3–4 random words." };
  const bits = personal
    .flatMap((p) => p.toLowerCase().split(/[\s@._-]+/))
    .filter((p) => p.length >= 3);
  if (bits.some((b) => lower.includes(b))) return { score: 1, label: "Weak", advice: "Try 3–4 random words. Your name makes it easy to guess." };
  let s = 1;
  if (pw.length >= 12) s++;
  if (pw.length >= 16) s++;
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  if (classes >= 3) s++;
  if (/(.)\1{2,}/.test(pw) || /^(?:\d+|[a-z]+)$/i.test(pw)) s = Math.max(1, s - 1);
  const score = Math.min(4, s) as Strength["score"];
  const label = (["Too short", "Weak", "Okay", "Good", "Strong"] as const)[score];
  const advice = score <= 1 ? "Try 3–4 random words. Longer beats complicated." : score === 2 ? "Okay. A few more characters would make it much stronger." : null;
  return { score, label, advice };
}

export const MIN_STRENGTH = 2;

/* ---------- Phone (required, never verified, never used to log in) ---------- */

export function exampleNational(country: string): string | null {
  try {
    const ex = getExampleNumber(country as CountryCode, examples);
    return ex ? ex.formatNational().replace(/^0/, "") : null;
  } catch {
    return null;
  }
}

/** Friendly format hint, e.g. "Nigerian mobile numbers have 10 digits after +234, like 803 555 0142." */
export function phoneHint(country: string): string {
  const c = countryOption(country);
  if (!c) return "Choose your country first so we can add the right code.";
  if (country === "NG") return "Nigerian mobile numbers have 10 digits after +234, like 803 555 0142.";
  const ex = exampleNational(country);
  let digits = 0;
  try {
    digits = getExampleNumber(country as CountryCode, examples)?.nationalNumber.length ?? 0;
  } catch {
    digits = 0;
  }
  return ex ? `Mobile numbers in ${c.name} have ${digits} digits after ${c.dial}, like ${ex}.` : `Enter your number without the ${c.dial} country code.`;
}

export function formatPhoneInput(raw: string, country: string): string {
  if (!country) return raw;
  if (raw.trim().startsWith("+")) return new AsYouType().input(raw.replace(/[^\d+]/g, ""));
  const digits = raw.replace(/\D/g, "");
  if (!digits || digits.startsWith("0")) return new AsYouType(country as CountryCode).input(digits);
  // "8035550142" → "803 555 0142": format as international, then drop the +234 we already show.
  const c = countryOption(country);
  if (!c) return digits;
  const intl = new AsYouType().input(`${c.dial}${digits}`);
  return intl.startsWith(c.dial) ? intl.slice(c.dial.length).trim() : digits;
}

export function toE164(raw: string, country: string): string | null {
  if (!country || !raw.trim()) return null;
  const p = parsePhoneNumberFromString(raw, country as CountryCode);
  return p && p.isValid() ? p.number : null;
}

export function phoneError(raw: string, country: string): string | null {
  if (!raw.trim()) return "Add a phone number. We only use it to contact you about applications and to help recover your account.";
  if (!country) return "Choose your country first so we can check the number.";
  return toE164(raw, country) ? null : phoneHint(country);
}

/** National format of a stored E.164 number, for pre-filling. */
export function nationalOf(e164: string, country: string): string {
  if (!e164) return "";
  const p = parsePhoneNumberFromString(e164, country as CountryCode);
  return p ? p.formatNational().replace(/^0/, "") : e164;
}

/* ---------- Misc ---------- */

/** c******@gmail.com */
export function maskEmail(email: string): string {
  const [local = "", domain = ""] = email.split("@");
  if (!domain) return email;
  return `${local.slice(0, 1)}${"*".repeat(Math.max(3, Math.min(6, local.length - 1)))}@${domain}`;
}

export const firstName = (full: string) => full.trim().split(/\s+/)[0] ?? "";
