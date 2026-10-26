import { cookies } from "next/headers";
import { createServerClient, parseCookieHeader } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_ON, userClient, userFromRequest } from "@/lib/supabase/server";
import type { CareerApiDeps, Session } from "./api";
import { careerDeps } from "./deps";
import { userGoalStore } from "./store";

/**
 * Production wiring for Career Intelligence. Server only.
 * Accounts are required (the evidence ledger is read with the server key), so without Supabase the pages and API say so instead of pretending.
 */
export const careerBackendReady = (): boolean => SUPABASE_ON && Boolean(process.env.SUPABASE_SECRET_KEY);

const URL_ = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY_ = () => process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

/** A Supabase client acting as the learner, from a request's cookies (RLS applies). It cannot persist refreshed cookies, which is fine for one request. */
function cookieClient(request: Request): SupabaseClient {
  const header = request.headers.get("cookie") ?? "";
  return createServerClient(URL_(), KEY_(), { cookies: { getAll: () => parseCookieHeader(header).map((c) => ({ name: c.name, value: c.value ?? "" })), setAll: () => {} } });
}

export function careerApiDeps(): CareerApiDeps {
  return {
    career: careerDeps(),
    async authenticate(request) {
      if (!careerBackendReady()) return "unavailable";
      const who = await userFromRequest(request);
      if (!who) return "signed-out";
      return { userId: who.user.id, goals: userGoalStore(who.token ? userClient(who.token) : cookieClient(request)) };
    },
  };
}

/** For server components: the signed-in learner and a goal store bound to their own session. Null when signed out. */
export async function pageSession(): Promise<Session | null> {
  if (!careerBackendReady()) return null;
  const jar = await cookies();
  const sb = createServerClient(URL_(), KEY_(), { cookies: { getAll: () => jar.getAll(), setAll: () => {} } });
  const { data } = await sb.auth.getUser();
  return data.user ? { userId: data.user.id, goals: userGoalStore(sb) } : null;
}
