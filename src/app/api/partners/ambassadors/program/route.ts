import { z } from "zod";
import { failure, json, readBody, requireUser } from "@/lib/partners/http";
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

const SubmitMission = z.object({
  missionId: z.string().uuid(),
  note: z.string().trim().min(8).max(1500),
  link: z.string().trim().url().max(2000).optional().or(z.literal("")),
});

export async function POST(request: Request) {
  const who = await requireUser(request);
  if ("error" in who) return who.error;
  const body = await readBody(request, SubmitMission, 8_192);
  if (!body.ok) return body.response;
  try {
    const result = await call(await partnersRpc(), "ambassador_mission_submit", {
      p_user: who.user.id,
      p_mission: body.data.missionId,
      p_evidence: {
        note: body.data.note,
        ...(body.data.link ? { link: body.data.link } : {}),
      },
    });
    const program = await call(await partnersRpc(), "ambassador_program_profile", { p_user: who.user.id });
    return json({ ok: true, result, program });
  } catch (e) {
    return failure(e);
  }
}
