import { getCountries } from "libphonenumber-js";
import { adminDb } from "@/lib/collector/db";
import { userFromRequest } from "@/lib/supabase/server";
import { persistCountryConfirmation } from "@/lib/auth/country-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Authenticated completion boundary for BOTH email/OTP and Google.
 * A Supabase Auth user may exist before consent (OTP/OAuth creates it);
 * this is the durable *Providia profile completion* transition.
 */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return Response.json({ reason: "cross-site" }, { status: 403 });
  const who = await userFromRequest(request);
  if (!who?.user) return Response.json({ reason: "signed-out" }, { status: 401 });
  if (!who.user.email_confirmed_at && !who.user.confirmed_at)
    return Response.json({ reason: "email-not-verified" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { country?: unknown; countrySource?: unknown; terms?: unknown } | null;
  const when = new Date().toISOString();
  // Server authoritative timestamp: user metadata, IP and client-sent dates are never trusted.
  const result = await persistCountryConfirmation(body, getCountries(), async (country) => {
    const { data, error } = await adminDb().from("profiles")
      .update({
        country,
        country_confirmed_at: when,
        signup_terms_accepted_at: when,
        signup_terms_version: "v1.0",
        updated_at: when,
      })
      .eq("id", who.user.id)
      .select("id").maybeSingle();
    return !error && !!data;
  });
  if (!result.ok) {
    return Response.json({ reason: result.reason }, { status: result.reason === "unavailable" ? 503 : 422 });
  }
  return Response.json({ completed: true, country: result.country }, { headers: { "Cache-Control": "no-store" } });
}
