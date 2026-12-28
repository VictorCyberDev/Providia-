import { supabase } from "@/lib/supabase/client";

/**
 * Persist the country the person explicitly confirmed. The profile row is created
 * by the auth.users trigger; a narrow auth.uid()-bound RPC is the only remote write path.
 * Demo mode has no remote profile row and continues to use the local store.
 */
export async function persistConfirmedCountry(country: string): Promise<void> {
  const code = country.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) throw new Error("Choose a valid country.");

  const client = supabase();
  if (!client) return;

  const { data: auth, error: authError } = await client.auth.getUser();
  if (authError || !auth.user) throw new Error("Please sign in again to save your country.");

  // Authenticated users intentionally have no direct UPDATE grant on profiles.
  // This narrow RPC checks auth.uid() server-side and writes only that user's country.
  const { error } = await client.rpc("profile_set_confirmed_country", { p_country: code });
  if (error) throw new Error("The confirmed country could not be saved.");
}
