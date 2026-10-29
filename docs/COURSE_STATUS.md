# Course library status (2026-10-29)

All **200 of 200** courses in the matrix are authored and pass the programmatic quality gate, including the strict whole-matrix gate (`COURSE_STRICT=1 npx playwright test --project=unit tests/unit/course-audit.spec.ts`). `python3 scripts/course-tracker.py --list` shows each course with its code.

## Audit counts (measured by `auditCourses`)

| Measure | Count |
| --- | --- |
| Courses | 200 (AI & Emerging Technology 100, Software, Product and Design 50, Leadership and Entrepreneurship 30, Career and Opportunity Mastery 20) |
| Modules | 1,127 |
| Lessons | 2,521 (one exercise each) |
| Learning objectives | 9,202 |
| Checkpoint questions | 7,472 |
| Assessment items (200 assessments) | 3,412 |
| Projects / simulations | 200 / 200 |
| Role mappings / skill mappings | 506 / 508 |
| Words of lesson text | 1,348,400 |
| References | 1,154 |

## How the last 73 were made

Written on 2026-10-29 by one author agent per course, working in parallel in 15 batches from the plan entries in `content/courses/_matrix/plan-<school>.json`, then passed to an independent reviewer per batch who rechecked answer keys, depth, repeated wording, references and honesty and repaired the files. 88 agents ran with no failures. One plan entry was corrected (`ai-product-design` listed its own prerequisite as its next course; it now points to `production-ai-reliability`).

## What this does not mean

- **No subject-matter expert has signed off the 73 new courses.** The reviewers were independent agents, not people with the relevant professional background.
- **Code samples were read and traced, not executed.**
- **Fast-moving content is marked for periodic review** (`reviewVolatility`): DevOps, AI-assisted engineering, digital marketing, leading in the AI era, mobile development and the Figma course.
- **Known weaknesses the reviewers left:** in many assessment items the correct answer is still marginally the longest option; some distractors are weaker than the key; courses in a cluster share the lesson skeleton the schema requires and some share one running fictional company; several scholarship and freelancing courses overlap on scam warnings. None fails the gate.
- **Reference links** were checked from the build sandbox; see `COURSE_REFERENCES_CHECK.md`.
