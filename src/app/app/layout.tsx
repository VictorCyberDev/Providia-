import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createServerClient } from "@supabase/ssr";
import { SUPABASE_ON } from "@/lib/supabase/server";
import { signupAccessFor, signupGateEnabled } from "@/lib/auth/signup-access";
import { AppShell } from "@/components/shell/AppShell";
import { LifecycleBoot } from "@/components/retention/LifecycleBoot";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Enforced on every /app/* route including direct deep links and reloads.
  // Public opportunities and course reading remain free and accessible.
  if (SUPABASE_ON && signupGateEnabled()) {
    const jar = await cookies();
    const sb = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      { cookies: { getAll: () => jar.getAll(), setAll: () => {} } },
    );
    const { data } = await sb.auth.getUser();
    if (data.user) {
      const status = await signupAccessFor(data.user.id);
      if (status === "incomplete" || status === "unavailable")
        redirect("/signup/complete");
    }
  }
  return (
    <>
      <LifecycleBoot />
      <AppShell>{children}</AppShell>
    </>
  );
}
