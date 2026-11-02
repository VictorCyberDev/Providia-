import { failure, json, requireUser } from "@/lib/partners/http";
import { call, partnersRpc } from "@/lib/partners/rpc";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const who = await requireUser(request);
  if ("error" in who) return who.error;
  try {
    const program = await call(await partnersRpc(), "ambassador_program_profile", { p_user: who.user.id });
    return json({ ok: true, program });
  } catch (e) {
    return failure(e);
  }
}
