import { DEMO_TODAY, getOpportunities } from "@/data";
import { FRAMEWORKS } from "@/domain/career/registry";
import type { DemandInput, NewsroomInput } from "@/domain/today/types";
import { loadCourses, loadPaths } from "@/lib/learn/catalog";
import { loadSimulations } from "@/lib/mastery/content";

/**
 * Server only. Gathers the real catalogues into the newsroom compiler's input. Courses, paths and simulations come from content/ on
 * disk (an invalid authored file is skipped by its loader and so never becomes a public item). If content/ is unreadable in this
 * runtime the curriculum franchises simply have nothing to compile; nothing is faked.
 */
export function loadNewsroomInput(date: string = DEMO_TODAY, demand: DemandInput[] = []): NewsroomInput {
  let courses: NewsroomInput["courses"] = [];
  let paths: NewsroomInput["paths"] = [];
  let simulations: NewsroomInput["simulations"] = [];
  try {
    courses = loadCourses().map((c) => ({ slug: c.slug, version: c.version, title: c.title, estimatedHours: c.estimatedHours, lastReviewed: c.lastReviewed, level: c.level, skills: c.skills, roles: c.roles }));
    paths = loadPaths();
  } catch {
    /* curriculum unavailable here */
  }
  try {
    simulations = loadSimulations().map((s) => ({ id: s.id, version: s.version, title: s.title, summary: s.summary, syntheticNotice: s.syntheticNotice, estimatedMinutes: s.estimatedMinutes, skills: s.skills }));
  } catch {
    /* simulations unavailable here */
  }
  return { date, opportunities: getOpportunities(), frameworks: FRAMEWORKS, courses, paths, simulations, demand };
}

/**
 * Demand objects from the growth runtime, with the distinct-user count taken from their k-anonymous observations (the database
 * refuses user-derived observations under 5 users). Any failure yields [] and a note: the demand-driven franchises then fall back to
 * their fixed rotation or to nothing, they never guess.
 */
export async function loadDemand(): Promise<{ demand: DemandInput[]; note: string | null }> {
  try {
    const { cronRpc, call } = await import("@/lib/growth/db");
    const rpc = await cronRpc();
    const objs = await call<Array<{ id: string; intent: string; audience: string; geography: string; lifecycleStage: string; priorityScore: number | null }>>(rpc, "growth_api_list_demand_objects", { p: { status: "active", limit: 30 } });
    const out: DemandInput[] = [];
    for (const o of objs) {
      if (o.priorityScore === null) continue;
      const obs = await call<Array<{ distinctUsers: number | null }>>(rpc, "growth_api_list_observations", { p: { demand_object_id: o.id, limit: 50 } });
      const users = obs.map((x) => x.distinctUsers ?? 0).reduce((a, b) => Math.max(a, b), 0);
      out.push({ id: o.id, intent: o.intent, audience: o.audience, geography: o.geography, lifecycleStage: o.lifecycleStage, priorityScore: Number(o.priorityScore), distinctUsers: users || null });
    }
    return { demand: out, note: null };
  } catch (e) {
    return { demand: [], note: `demand unavailable: ${e instanceof Error ? e.message.slice(0, 100) : "unknown"}` };
  }
}
