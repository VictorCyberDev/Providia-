import { ALLOWED_AUTHORITY } from "@/domain/career/evidence";
import type { RecordEvidenceInput } from "@/lib/career/evidence-server";
import type { JudgeProvider, JudgeRequest } from "./judge";
import type { MasteryDeps } from "./service";
import { MemoryMasteryStore } from "./memory-store";
import type { Check } from "@/domain/mastery/rubric";
import type { Rubric } from "@/domain/mastery/rubric";

/** Test doubles for mastery. Not imported by production code. */

export interface RecordedEvidence extends RecordEvidenceInput { id: number }

/** Mirrors record_learner_evidence (0045): authority must fit the kind, one row per (user, skill, kind, source). */
export function fakeRecorder() {
  const rows: RecordedEvidence[] = [];
  const record = async (i: RecordEvidenceInput): Promise<boolean> => {
    if (!ALLOWED_AUTHORITY[i.kind]?.includes(i.authority)) throw new Error(`authority ${i.authority} cannot vouch for ${i.kind}`);
    if (rows.some((r) => r.userId === i.userId && r.skill === i.skill && r.kind === i.kind && r.sourceRef === i.sourceRef)) return false;
    rows.push({ ...i, id: rows.length + 1 });
    return true;
  };
  return { rows, record };
}

export interface FakeJudge extends JudgeProvider { calls: JudgeRequest[]; respond: (req: JudgeRequest) => unknown }

/** A provider whose answer the test controls. `respond` may return garbage on purpose. */
export function fakeJudge(respond: (req: JudgeRequest) => unknown): FakeJudge {
  const j: FakeJudge = { name: "fake-judge", calls: [], respond, async judge(req) { j.calls.push(req); return j.respond(req); } };
  return j;
}
export const scoresAll = (value: number) => (req: JudgeRequest) => ({ scores: Object.fromEntries(req.criteria.map((c) => [c.id, value])), feedback: Object.fromEntries(req.criteria.map((c) => [c.id, `fake feedback for ${c.id}`])) });

export function testDeps(judge: JudgeProvider | null): { deps: MasteryDeps; store: MemoryMasteryStore; evidence: ReturnType<typeof fakeRecorder>; changed: Array<{ userId: string; skills: string[] }> } {
  const store = new MemoryMasteryStore();
  const evidence = fakeRecorder();
  const changed: Array<{ userId: string; skills: string[] }> = [];
  return { deps: { store, record: evidence.record, judge, onEvidenceChanged: (userId, skills) => void changed.push({ userId, skills }) }, store, evidence, changed };
}

/**
 * Build a submission that satisfies every deterministic check of a rubric that has a simple expected value, from the rubric itself.
 * Checks that need authored structure (json_assert, regex) are satisfied through `extra`, keyed by check id. Used to prove the
 * authored rubrics are satisfiable, so a learner who does the work correctly can be accepted.
 */
const path0 = (root: Record<string, unknown>, p: string): unknown => p.split(".").reduce<unknown>((a, k) => (a && typeof a === "object" ? (a as Record<string, unknown>)[k] : undefined), root);

export function solveFromRubric(rubric: Rubric, extra: Record<string, unknown> = {}): { content: Record<string, unknown>; links: string[] } {
  const content: Record<string, unknown> = {};
  const texts: Record<string, string[]> = {};
  const links: string[] = [];
  const set = (path: string, value: unknown) => {
    const parts = path.split(".");
    let cur = content;
    parts.slice(0, -1).forEach((p) => (cur = (cur[p] ??= {}) as Record<string, unknown>));
    const last = parts[parts.length - 1];
    if (value && typeof value === "object" && !Array.isArray(value) && cur[last] && typeof cur[last] === "object") Object.assign(cur[last] as object, value);
    else cur[last] = value;
  };
  const filler = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
  for (const c of rubric.checks as Check[]) {
    if (c.id in extra) {
      if (c.kind === "links") links.push(...(extra[c.id] as string[]));
      else if (c.kind === "regex") (texts[c.path] ??= []).push(extra[c.id] as string);
      else set(c.path, extra[c.id]);
      continue;
    }
    switch (c.kind) {
      case "equals": set(c.path, c.expected); break;
      case "numeric_close": set(c.path, c.expected); break;
      case "cases": set(c.path, { ...c.expected }); break;
      case "set_equals": set(c.path, c.expected); break;
      case "sections": (texts[c.path] ??= []).push(c.sections.map((s) => `## ${s}\ntext`).join("\n")); break;
      case "min_words": (texts[c.path] ??= []).push(filler(c.min + 5)); break;
      case "links": links.push("https://example.org/work"); break;
      case "json_assert":
        // a second structural check over a document an earlier extra already supplied is satisfied by that document
        if (path0(content, c.path) === undefined) throw new Error(`solveFromRubric needs an extra for check ${c.id}`);
        break;
      default: throw new Error(`solveFromRubric needs an extra for check ${c.id} (${c.kind})`);
    }
  }
  for (const [p, parts] of Object.entries(texts)) set(p, parts.join("\n"));
  return { content, links };
}

const json = (o: unknown) => JSON.stringify(o);

/** Hand-written correct answers for the checks that need authored structure, keyed by task id then check id. */
export const SOLUTION_EXTRAS: Record<string, Record<string, unknown>> = {
  "ai-invoice-process-automation": { "cites-data": "The approval step is the bottleneck, not the PDFs." },
  "ai-support-triage-workflow": {
    "spec-structure": json({
      nodes: [
        { id: "n1", type: "classify" },
        { id: "n2", type: "human_review", condition: "confidence < 0.8" },
        { id: "n3", type: "route" },
        { id: "n4", type: "notify", never_auto: "abuse-escalation tickets are never answered by the bot" },
        { id: "n5", type: "log" },
      ],
      confidence_threshold: 0.8,
      fallback: "if the model call fails, route to the general human queue",
      logging: "ticket id, model, confidence, route, reviewer",
    }),
  },
  "ai-llm-response-evaluation": {
    suite: json({
      cases: [1, 2, 3, 4, 5, 6].map((i) => ({ input: `question ${i}`, expected: `must cite policy clause ${i}`, category: i > 4 ? "trap" : "fact" })),
      metrics: [{ name: "unsupported_rate", threshold: 0.05 }, { name: "refusal_on_trap", threshold: 0.95 }],
      run_on: "every model or prompt change",
    }),
  },
  "ai-rag-pipeline-build": {
    spec: json({
      stages: [{ name: "ingest" }, { name: "chunk" }, { name: "embed" }, { name: "index" }, { name: "retrieve" }, { name: "generate" }],
      chunk: { size_tokens: 200, overlap_tokens: 30 },
      retrieve: { top_k: 4 },
      generate: { require_citations: true, refuse_when_unsupported: true },
      evaluation: "recall at 4 on a fixed question set, citation audit",
    }),
  },
  "ai-agent-workflow-design": {
    spec: json({
      tools: [{ name: "search_kb", permission: "auto" }, { name: "create_ticket", permission: "auto" }, { name: "send_customer_email", permission: "approval" }],
      max_steps: 12,
      stop_conditions: ["ticket created", "approval pending"],
      approval: { approver_role: "support lead", timeout_minutes: 60 },
      logging: "every tool call with arguments and approval id",
    }),
  },
  "ai-data-problem-investigation": { "model-warning": "Do not train the forecasting model on this series before it is deduplicated." },
  "ai-feature-specification": { "numeric-target": "Success: at least 80% of drafts are sent with minor edits.", "chose-good-fit": "f4" },
  "ai-rag-evaluation-report": {
    link: ["https://github.com/example-user/rag-eval"],
    counts: json({ correct: 17, total: 20, reported: 0.85 }),
    "mentions-top-k": "Retrieval used top-k of 4.",
  },
  "ai-feature-spec-project": { "numeric-target": "Success metric: cut handling time by 20 percent." },
};
