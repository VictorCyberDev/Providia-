# Learn 3.0 — existing catalogue compatibility finding (2026-11-21)

## Observed actual source contracts
- `src/lib/learn/catalog.ts`: reads authored JSON from `content/courses/*.json`; validates `courseSchema`; invalid files silently skipped at runtime; a proper audit exists and must run before publishing.
- `src/domain/learn/course.ts`: `estimatedHours` minimum **2**, `modules` minimum **4**, each module minimum **2** lessons; `THRESHOLDS.minLessonsPerCourse=8`, `minModules=4`, `minLessonWords=200`, `minAssessmentItems=10`; project required by the current registered course versions.
- `src/lib/learn/service.ts`: `contentHash` and `ensureVersion` enforce content-hash/version agreement and reject silent revisions. Existing enrolled learners must retain version integrity.
- `src/lib/learn/types.ts` + Supabase `learn_*`: durable checkpoint, assessment, project acceptance and course completion depend on version snapshots.
- Existing registered course versions: nine at v1.0.0 (see `LIVE_ACTIVATION_AND_LEARNING_BASELINE_20261121.md`); existing enrolments must not be reset.

## Found source incompatibility with approved new catalogue
The approved 100 short courses target 30–90 minutes and 3–7 short lessons. The current canonical validator would reject every faithful course of this format due to its 2-hour, 4-module, 8-lesson minima. Inserting filler lessons just to pass audit would violate the founder's instruction.

## Required code changes, not yet implemented
1. Introduce a differentiated versioned **short-course content contract** (explicit kind/type; 3–7 lessons; objectives, exercises, assessment, real artifact and accessible diagrams), preserving the full-course contract unchanged.
2. Extend the catalogue loader, server progress/assessment service, route rendering, audit, content matrix, migration compatibility and tests to understand both contracts; avoid making the existing full courses weaker.
3. Validate new short-course cohort against existing exact concepts/slugs, protect current full-course content hashes and historic progress snapshots.
4. Deliver the first authenticated end-to-end Learn completion with an existing course before new content publication.
5. Only then stage five reviewed batches of 20, with canonical slug, version, exact source citations, original content, alt text, exercise, rubric, completion proof and verified production URL.

Status: **M06 IN_PROGRESS / CONTENT-CONTRACT INCOMPATIBILITY CONFIRMED / 100 new courses NOT STARTED**. No model or production migration changed here.
