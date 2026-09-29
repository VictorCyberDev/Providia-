import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Supabase with the secret key (bypasses RLS). Server only; never import from client code. */
export function adminDb(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("Supabase secret key missing");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
