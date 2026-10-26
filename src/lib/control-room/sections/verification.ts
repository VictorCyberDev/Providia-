import { counts, countsText, countRows, fmtAgo, fmtN, makeTable, makeTile, num, obj, readMetric, sectionOf, str, type SectionView, type SqlSection } from "../model";

export const VERIFICATION_DEF = {
  id: "verification",
  title: "Verification",
  summary: "Provenance sources, immutable snapshots, fact evidence, strict verification, open fact flags and material changes. Read-only: nothing here changes a verification state.",
};
const FN = "control_room_verification()";

export function buildVerification(raw: SqlSection): SectionView {
  const asOf = raw.as_of;
  const m = (k: string) => readMetric(raw, k);

  const sources = makeTile(
    { id: "sources", label: "Sources", definition: "Registered provenance sources (official and secondary) and how many are marked unavailable.", window: "Current state", source: `opportunity_sources · ${FN}.sources`, confidence: "Exact. Zero sources means provenance has not begun, not that nothing is wrong." },
    m("sources"),
    asOf,
    (v) => { const s = obj(v); const un = num(s.unavailable) ?? 0; return { value: fmtN(num(s.total) ?? 0), detail: `${fmtN(un)} unavailable · ${countsText(counts(s.by_status)) || "none registered"}`, tone: un > 0 ? "attention" : "neutral" }; },
  );
  const snapshots = makeTile(
    { id: "snapshots", label: "Snapshots", definition: "Immutable fetches of a source. Unreadable = the fetch did not produce a readable page.", window: "All time and last 30 days", source: `opportunity_source_snapshots · ${FN}.snapshots`, confidence: "Exact." },
    m("snapshots"),
    asOf,
    (v) => { const s = obj(v); return { value: fmtN(num(s.total) ?? 0), detail: `${fmtN(num(s.last_30d) ?? 0)} in 30 d · ${fmtN(num(s.unreadable_30d) ?? 0)} unreadable in 30 d · latest ${fmtAgo(str(s.latest_fetched_at), asOf)}` }; },
  );
  const evidence = makeTile(
    { id: "evidence", label: "Fact evidence", definition: "Fact-level evidence records and how many cycles have at least one.", window: "All time", source: `opportunity_fact_evidence · ${FN}.evidence`, confidence: "Exact. Observed facts from re-checks are not evidence rows; only reviewed, source-bound facts are." },
    m("evidence"),
    asOf,
    (v) => { const e = obj(v); return { value: fmtN(num(e.total) ?? 0), detail: `${fmtN(num(e.cycles_with_evidence) ?? 0)} cycles with evidence · ${countsText(counts(e.by_evidence_status)) || "no rows"}` }; },
  );
  const strict = makeTile(
    { id: "strict-verified", label: "Strictly verified cycles", definition: "Cycles that pass the M3 strict verification gate (every required fact supported by source-bound, reviewed evidence).", window: "Current state", source: `opportunity_cycle_editorial_state · ${FN}.cycles_verification`, confidence: "Exact. Counts only what the gate has accepted; never inferred from freshness or from a re-check." },
    m("cycles_verification"),
    asOf,
    (v) => { const c = obj(v); const total = num(c.cycles) ?? 0; const sv = num(c.strict_verified) ?? 0; return { value: fmtN(sv), detail: `of ${fmtN(total)} cycles`, tone: total > 0 && sv === 0 ? "attention" : "neutral" }; },
  );
  const stale = makeTile(
    { id: "stale-verification", label: "Stale verification", definition: "Strictly verified cycles whose verification is older than 90 days, plus cycles already in reverify_required. The 90-day line is a reporting threshold only; it never changes a state.", window: "Current state", source: `opportunity_cycle_editorial_state · ${FN}.cycles_verification`, confidence: "Exact for the stated threshold." },
    m("cycles_verification"),
    asOf,
    (v) => { const c = obj(v); const s = num(c.stale_verified_90d) ?? 0; const r = num(c.reverify_required) ?? 0; return { value: fmtN(s + r), detail: `${fmtN(s)} verified over 90 d ago · ${fmtN(r)} awaiting re-verification · ${fmtN(num(c.source_unavailable) ?? 0)} source unavailable`, tone: s + r > 0 ? "attention" : "neutral" }; },
  );
  const flags = makeTile(
    { id: "open-flags", label: "Open fact flags", definition: "Fact-level review flags raised by re-checks and not yet cleared by an editor.", window: "Current state", source: `source_fact_flags · ${FN}.open_flags`, confidence: "Exact. A flag is a prompt to review one fact; the cycle's other facts are unaffected." },
    m("open_flags"),
    asOf,
    (v) => { const f = obj(v); const n = num(f.open) ?? 0; return { value: fmtN(n), detail: n === 0 ? "no open flags" : `${fmtN(num(f.cycles_affected) ?? 0)} cycles · oldest raised ${fmtAgo(str(f.oldest_raised_at), asOf)} · ${countsText(counts(f.by_fact))}`, tone: n > 0 ? "attention" : "neutral" }; },
  );
  const material = makeTile(
    { id: "material-changes", label: "Material changes", definition: "Detected changes classed material or critical.", window: "30 days before the as-of time", source: `opportunity_change_events · ${FN}.material_changes_30d`, confidence: "Exact count of recorded change events. Only changes the re-check rules can detect are recorded." },
    m("material_changes_30d"),
    asOf,
    (v) => { const c = obj(v); const mat = num(c.material) ?? 0; const crit = num(c.critical) ?? 0; return { value: fmtN(mat + crit), detail: `${fmtN(mat)} material · ${fmtN(crit)} critical · ${fmtN(num(c.cycles_affected) ?? 0)} cycles`, tone: crit > 0 ? "critical" : mat > 0 ? "attention" : "neutral" }; },
  );

  const byState = makeTable(
    { id: "editorial-states", caption: "Editorial state of cycles", columns: ["State", "Cycles"], empty: "No editorial state recorded.", note: "Source: control_room_verification().cycles_verification.by_state." },
    m("cycles_verification"),
    (v) => countRows(counts(obj(v).by_state)),
  );
  const tiers = makeTable(
    { id: "source-tiers", caption: "Sources by tier", columns: ["Tier", "Sources"], empty: "No sources registered.", note: "Tier 1 = official owner or application page. Source: control_room_verification().sources.by_tier." },
    m("sources"),
    (v) => Object.entries(counts(obj(v).by_tier)).sort(([a], [b]) => a.localeCompare(b)).map(([k, n]) => [k.replace("tier_", "Tier "), fmtN(n)]),
  );

  return sectionOf(VERIFICATION_DEF, asOf, [strict, stale, sources, snapshots, evidence, flags, material], [byState, tiers]);
}
