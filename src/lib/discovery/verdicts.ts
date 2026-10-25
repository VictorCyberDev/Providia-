import { FRAMEWORKS } from "@/domain/career/registry";
import { getGraph } from "@/components/web/graph/load";
import { competencyView, pathView, roleView, skillView } from "@/components/web/graph/model";
import { loadPaths } from "@/lib/learn/catalog";
import { entityId } from "./urls";
import type { PageVerdict } from "./entities";

/**
 * What each graph page does for each entity, taken from the page's own rule (verdictFor in src/components/web/graph/model.ts), so a
 * machine surface never lists a page that answers 404 and never advertises a page that asks for noindex. Server only. Not imported
 * by ./source.ts (the graph loader imports that file), only by ./public-index.ts.
 */
export function graphVerdicts(): Record<string, PageVerdict> {
  const g = getGraph();
  const out: Record<string, PageVerdict> = {};
  for (const f of FRAMEWORKS) {
    for (const c of f.competencies) out[entityId("competency", c.id)] = competencyView(g, c.id)?.verdict ?? "missing";
    for (const s of f.skills) out[entityId("skill", s.id)] = skillView(g, s.id)?.verdict ?? "missing";
    for (const r of f.roles) out[entityId("career", r.id)] = roleView(g, r.id)?.verdict ?? "missing";
  }
  for (const p of loadPaths()) out[entityId("path", p.id)] = pathView(g, p.id)?.verdict ?? "missing";
  return out;
}
