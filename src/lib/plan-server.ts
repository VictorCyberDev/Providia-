import { userClient, userFromRequest } from "@/lib/supabase/server";
import { isConfirmedAdmin } from "@/lib/security/admin-identity";

/** Who is asking, and are they Plus (or an admin)? Server only; the plan comes from Supabase, not the browser. */
export async function planFromRequest(req: Request): Promise<{ signedIn: boolean; plus: boolean; admin: boolean; userId: string | null; token: string | null }> {
  const who = await userFromRequest(req);
  if (!who) return { signedIn: false, plus: false, admin: false, userId: null, token: null };
  const admin = isConfirmedAdmin(who.user);
  let plus = false;
  if (who.token) {
    const { data } = await userClient(who.token).rpc("my_plan");
    plus = Boolean((data as { plus?: boolean } | null)?.plus);
  }
  return { signedIn: true, plus, admin, userId: who.user.id, token: who.token };
}
