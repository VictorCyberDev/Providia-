import { SIGNUP_TERMS_VERSION } from "@/lib/auth/signup-terms-version";
import { getCountries } from "libphonenumber-js";
import { adminDb } from "@/lib/collector/db";
import { userFromRequest } from "@/lib/supabase/server";
import { persistCountryConfirmation, type CountryConfirmationInput } from "@/lib/auth/country-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Authenticated completion boundary for BOTH email/OTP and Google.
 * A Supabase Auth user may exist before consent (OTP/OAuth creates it);
 * this is the durable *Providia profile completion* transition.
 */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  // Next behind a reverse proxy can expose an internal request origin. The
  // build-time public origin is explicit and trusted; never accept arbitrary
  // forwarded-host headers as permission to submit a cross-site request.
  const requestOrigin = new URL(request.url).origin;
  let publicOrigin: string | undefined;
  try {
    const configured = process.env.NEXT_PUBLIC_SITE_URL;
    if (configured) {
      const url = new URL(configured);
      if (url.protocol === "https:" || url.protocol === "http:") publicOrigin = url.origin;
    }
  } catch { /* Missing/invalid configuration must not broaden access. */ }
  if (origin && origin !== requestOrigin && origin !== publicOrigin)
    return Response.json({ reason: "cross-site" }, { status: 403 });
  const who = await userFromRequest(request, { allowIncomplete: true });
  if (!who?.user) return Response.json({ reason: "signed-out" }, { status: 401 });
  if (!who.user.email_confirmed_at && !who.user.confirmed_at)
    return Response.json({ reason: "email-not-verified" }, { status: 403 });
  // An authenticated browser can still send a large body: cap before parsing.
  if (Number(request.headers.get("content-length") ?? "0") > 2048)
    return Response.json({ reason: "too-large" }, { status: 413 });
  const raw = await request.text().catch(() => "");
  if (raw.length > 2048) return Response.json({ reason: "too-large" }, { status: 413 });
  let body: CountryConfirmationInput | null = null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) body = parsed;
  } catch { /* invalid payload handled as invalid country */ }

  // A single database RPC transaction atomically saves the private authority
  // record and its public profile projection. Never use a user-writable
  // profiles.country/consent column for protected-route authorization.
  const result = await persistCountryConfirmation(body, getCountries(), async (country) => {
    const { data, error } = await adminDb().rpc("record_signup_country_confirmation", {
      p_user_id: who.user.id, p_country: country, p_terms_version: SIGNUP_TERMS_VERSION,
    });
    return !error && data === true;
  }, SIGNUP_TERMS_VERSION);
  if (!result.ok) {
    const status = result.reason === "unavailable" ? 503 : result.reason === "terms-version-changed" ? 409 : 422;
    return Response.json({ reason: result.reason }, { status, headers: { "Cache-Control": "private, no-store" } });
  }
  return Response.json({ completed: true, country: result.country }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
