import type { SupabaseClient } from "@supabase/supabase-js";
import { adminDb } from "@/lib/collector/db";

/** Simulation runs (migration 0057): in-progress stage answers until submitted. Server only. */
export async function saveRun(userId: string, simulationId: string, version: string, answers: Record<string, unknown>, db: SupabaseClient = adminDb()): Promise<void> {
  const { data: open } = await db.from("mastery_simulation_runs").select("id").eq("user_id", userId).eq("simulation_id", simulationId).is("submitted_at", null).maybeSingle();
  if (open) {
    const { error } = await db.from("mastery_simulation_runs").update({ answers, simulation_version: version }).eq("id", open.id);
    if (error) throw new Error(error.message);
    return;
  }
  const { error } = await db.from("mastery_simulation_runs").insert({ user_id: userId, simulation_id: simulationId, simulation_version: version, answers });
  if (error) throw new Error(error.message);
}

export async function loadOpenRun(userId: string, simulationId: string, db: SupabaseClient = adminDb()): Promise<{ answers: Record<string, unknown>; version: string } | null> {
  const { data, error } = await db.from("mastery_simulation_runs").select("answers, simulation_version").eq("user_id", userId).eq("simulation_id", simulationId).is("submitted_at", null).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? { answers: (data.answers ?? {}) as Record<string, unknown>, version: data.simulation_version as string } : null;
}

/** Lock the open run to the submission it produced. A run with no submission, or a run already submitted, is left alone. */
export async function lockRun(userId: string, simulationId: string, submissionId: string, db: SupabaseClient = adminDb()): Promise<void> {
  await db.from("mastery_simulation_runs").update({ submission_id: submissionId, submitted_at: new Date().toISOString() }).eq("user_id", userId).eq("simulation_id", simulationId).is("submitted_at", null);
}
