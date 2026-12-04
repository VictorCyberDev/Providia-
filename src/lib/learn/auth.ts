import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { SUPABASE_ON } from "@/lib/supabase/server";
import { signupAccessFor } from "@/lib/auth/signup-access";

/**
 * Who is signed in, for Learn server components, read from the Supabase session cookies. The page never trusts anything the browser
 * sends about progress; it only learns the learner's id here and then reads the server's own tables.
 */
export interface Learner {
  id: string;
  email: string | null;
  name: string | null;
}

/** Progress and certificates need accounts (Supabase) and the server key. When absent, Learn says so instead of pretending. */
export const learnBackendReady = (): boolean => SUPABASE_ON && Boolean(process.env.SUPABASE_SECRET_KEY);

export async function currentLearner(): Promise<Learner | null> {
  if (!SUPABASE_ON) return null;
  const jar = await cookies();
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: { getAll: () => jar.getAll(), setAll: () => {} },
  });
  const { data } = await sb.auth.getUser();
  const u = data.user;
  if (!u) return null;
  const status = await signupAccessFor(u.id);
  if (status !== "legacy" && status !== "complete") return null;
  const meta = (u.user_metadata ?? {}) as { full_name?: unknown; name?: unknown };
  const name = typeof meta.full_name === "string" ? meta.full_name : typeof meta.name === "string" ? meta.name : null;
  return { id: u.id, email: u.email ?? null, name: name?.trim() || null };
}
