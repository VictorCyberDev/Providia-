import { crossSite, fail, json, learnerOnly, readJson } from "@/lib/launch/http";
import { parseLaunchProfile } from "@/lib/launch/profile";
import { emptyFacts, emptyPrefs } from "@/domain/launch/types";
import { supabaseLaunchStore } from "@/lib/launch/supabase-store";

export const dynamic = "force-dynamic";

/** The facts and preferences the learner states for career matching (right to work, languages, experience, degree, relocation, work mode, pay). */
export async function GET(request: Request) {
  const who = await learnerOnly(request);
  if ("error" in who) return who.error;
  try {
    const p = await supabaseLaunchStore().getProfile(who.userId);
    return json(200, { profile: p ?? { facts: emptyFacts(), prefs: emptyPrefs() }, stated: p !== null });
  } catch (e) {
    return fail(e);
  }
}

/** Replace the learner's stated facts. A field left out or null means "not said", and is stored that way. */
export async function PUT(request: Request) {
  const blocked = crossSite(request);
  if (blocked) return blocked;
  const who = await learnerOnly(request);
  if ("error" in who) return who.error;
  const body = await readJson(request, 8_000);
  if (body instanceof Response) return body;
  const parsed = parseLaunchProfile(body);
  if (!parsed.ok) return json(400, { reason: "bad_input", message: parsed.error });
  try {
    await supabaseLaunchStore().saveProfile(who.userId, parsed.value);
    return json(200, { profile: parsed.value });
  } catch (e) {
    return fail(e);
  }
}
