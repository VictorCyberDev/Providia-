# AI Lecturer (M14-AI)

The lecturer teaches from canonical course and learner state. It is not a chatbot beside the content, and it is subordinate to deterministic server logic: it cannot record progress, change results, validate projects or issue certificates. No exported function in its modules writes learner state (enforced by `tests/unit/lecturer-boundary.spec.ts`).

## Layout

| Path | Role |
|---|---|
| `src/domain/lecturer` | Pure logic: `buildContext`, `planTeaching`, integrity and injection guards, `assemblePrompt`, `postCheck`, deterministic `deterministicHelp`, `checkCheckpoint` |
| `src/lib/lecturer` | Provider (Groq, same model and key as `/api/ai`), quota, burst limiter, read-only state ports, `runLecturer` orchestration |
| `src/app/api/learn/lecturer/route.ts` | Authenticated, zod-validated API |
| `src/components/learn/LecturerPanel.tsx` | Accessible client panel |

## Context and minimisation
`buildContext` returns the lesson (objectives, explanation, example, worked example, misconception, checkpoints, recap), the derived level of the course's skills, prerequisite gaps from the skill graph, weak/strong skills, progress counts and the goal role (links only for skills the lesson teaches). A token budget (default 2200, about 4 chars per token) trims the least useful material first and the trimming is reported in `excluded`.

Never sent: name, email, account ids, documents, CV or Vault content, assessment items/choices/keys, project submissions, raw evidence records (ids, timestamps, sources), other learners' data, plan or payment details. A checkpoint key is included only for a formative checkpoint the learner has already answered on the lesson page.

## Adaptive policy (real state only)
First match wins for `auto`: missing prerequisite (skill below "learning" in the prerequisite chain) -> revision first at foundation depth; wrong checkpoint -> explain it; repeated weakness (3+ attempts, under 60%) -> another example at foundation depth; strong (4+ attempts, 85%+, and no gaps) -> go deeper at stretch depth; otherwise check understanding. An explicit mode is always honoured. Career framing uses only the goal role's own requirement text for skills the lesson teaches; with no link it says so.

## Integrity and safety
- Live graded attempt, client-declared assessment surface, or a request for assessment answers -> deterministic refusal, no model call, no quota spent. The client can tighten but never loosen; a server `live` status always wins.
- Assessment items are never in the model context, and `postCheck` also rejects any reply that quotes an assessment prompt.
- Learner text is untrusted DATA in the user turn, delimiter-defused. Rule-override, prompt-extraction, answer-key and state-change attempts get no model call: a refusal plus lesson-based help.
- Replies are parsed to a fixed shape, bounded, stripped of sentences claiming to have recorded or issued anything, rejected on prompt leakage (canary and delimiters), and rejected on "the answer is..." statements in hint, socratic, quiz and check modes. Any rejection falls back to deterministic help.

## Plans and degradation
Free: 15 lecturer messages a day through the existing `ai_take` RPC (the database clamps the shared daily counter to 20). Plus: 60 a day counted on the same `ai_usage` row. Plus raises only the count; the prompt, teaching plan and checks are identical (tested). When the allowance is used up, the model is off, or a reply fails post-checks, the response is built from the lesson's own misconception, worked example, checkpoint explanations and recap, with `degraded: true` and a plain statement. Deterministic help is unlimited, so the free tier stays useful. Model replies are never cached (they depend on personal state); deterministic help is cheap and pure.

## API
`POST /api/learn/lecturer` with `Authorization: Bearer <access token>`.
- `action: "ask"` (default): `{courseSlug, lessonId, mode (a mode or "auto"), message?, surface?, goalRoleId?, hintLevel?, checkpointAttempts?}` -> `{mode, message, hints?, quiz?, followUps?, plan:{reasons[]}, degraded, degradedReason?}`. No answer-key field exists in the type.
- `action: "check"`: `{courseSlug, lessonId, checkpointAnswer:{index, selected}}` -> `{correct, explanation}` from the course JSON for a formative checkpoint; refused on the assessment surface or a live attempt. Records nothing.
Errors: 400 bad request, 401 signed out, 404 unknown lesson, 413 too large, 429 burst limit.

## Not done
See `docs/integration/lecturer.md`: session transcript persistence, attempt/progress ports and the live-attempt signal depend on learn tables owned elsewhere. The burst limiter is per server instance.
