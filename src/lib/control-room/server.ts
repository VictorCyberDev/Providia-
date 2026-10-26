import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminDb } from "@/lib/collector/db";
import { SUPABASE_ON } from "@/lib/supabase/server";
import { isConfirmedAdmin } from "@/lib/security/admin-identity";
import { loadCourseQuality } from "./course-quality-server";
import { loadSitemapCounts } from "./discovery-server";
import type { LoaderDeps, ReadModelClient } from "./loader";

/** Server only. Production wiring of the Control Room loader. */

/** Adapts the service-role Supabase client to the loader's `read` contract. */
export function supabaseReadClient(db: SupabaseClient): ReadModelClient {
  return {
    async read(fn, signal) {
      const { data, error } = await db.rpc(fn).abortSignal(signal);
      if (error) throw new Error(error.message || "database read failed");
      return data;
    },
  };
}

export type AdminAccess = { status: "ok"; deps: LoaderDeps } | { status: "offline" } | { status: "unauthenticated" } | { status: "forbidden" };

/**
 * Admin check for server-rendered pages (defence in depth: src/proxy.ts already restricts /admin). The signed-in user comes
 * from the session cookies and must be in ADMIN_EMAILS; only then is the service-role client created.
 */
export async function adminAccess(): Promise<AdminAccess> {
  if (!SUPABASE_ON) return { status: "offline" };
  const store = await cookies();
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: { getAll: () => store.getAll(), setAll: () => {} },
  });
  const { data } = await sb.auth.getUser();
  if (!data.user) return { status: "unauthenticated" };
  if (!isConfirmedAdmin(data.user)) return { status: "forbidden" };
  return { status: "ok", deps: loaderDeps(adminDb()) };
}

export const loaderDeps = (db: SupabaseClient): LoaderDeps => ({
  client: supabaseReadClient(db),
  loadCourseQuality: () => loadCourseQuality(),
  loadSitemapCounts: () => loadSitemapCounts(),
});
