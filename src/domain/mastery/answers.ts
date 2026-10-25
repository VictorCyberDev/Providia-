import type { Project, Simulation } from "./tasks";

/**
 * Normalise untrusted submitted content to exactly the shape the authored task defines. Unknown stages and fields are
 * dropped, values are type-checked and size-capped. What survives is what is stored and evaluated.
 */

const MAX_TEXT = 12_000;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const cleanText = (v: unknown, max = MAX_TEXT) => (typeof v === "string" ? v.replace(/\u0000/g, "").slice(0, max) : undefined);

export function sanitizeSimulationAnswers(sim: Simulation, raw: unknown): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  if (!isObj(raw)) return out;
  for (const st of sim.stages) {
    const rs = raw[st.id];
    if (!isObj(rs)) continue;
    const o: Record<string, unknown> = {};
    for (const f of st.fields) {
      const v = rs[f.id];
      if (v === undefined || v === null) continue;
      if (f.type === "text") {
        const t = cleanText(v, 400);
        if (t && t.trim()) o[f.id] = t;
      } else if (f.type === "longtext" || f.type === "json") {
        const t = cleanText(v);
        if (t && t.trim()) o[f.id] = t;
      } else if (f.type === "number") {
        const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v.replace(/,/g, "")) : NaN;
        if (Number.isFinite(n)) o[f.id] = n;
      } else if (f.type === "select") {
        if (typeof v === "string" && f.options.some((x) => x.id === v)) o[f.id] = v;
      } else if (f.type === "mapping" && isObj(v)) {
        const m: Record<string, string> = {};
        for (const row of f.rows) {
          const c = v[row.id];
          if (typeof c === "string" && f.options.some((x) => x.id === c)) m[row.id] = c;
        }
        if (Object.keys(m).length) o[f.id] = m;
      }
    }
    if (Object.keys(o).length) out[st.id] = o;
  }
  return out;
}

export function sanitizeProjectContent(_project: Project, raw: unknown): { document?: string; results?: string } {
  const out: { document?: string; results?: string } = {};
  if (!isObj(raw)) return out;
  const d = cleanText(raw.document, 30_000);
  const r = cleanText(raw.results, 20_000);
  if (d && d.trim()) out.document = d;
  if (r && r.trim()) out.results = r;
  return out;
}
