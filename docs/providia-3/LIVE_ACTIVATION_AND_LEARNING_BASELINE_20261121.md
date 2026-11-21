# Providia M01 / M06 / M12 — live evidence and reproducible baseline (2026-11-21)

## Query provenance
Read-only queries against Supabase project `lspjcibznfeqvwoqpquz` on 2026-11-21. No personal event records or identifiers extracted. Event tallies are not unique users, and visit events are not verified conversions.

### 30-day `analytics_events` observations
| Event | Rows | Distinct nonempty session IDs |
|---|---:|---:|
| `view` | 3,560 | 1,087 |
| `time` | 3,332 | 695 |
| `onboarding_done` | 118 | 83 |
| `signup_google` | 54 | 54 |
| `start_application` | 36 | 31 |
| `letter_start` | 22 | 18 |
| `onboarding_intent` | 21 | 21 |
| `vault_add` | 20 | 9 |
| `signup_email` | 12 | 12 |
| `search` | 6 | 3 |
| `save_scholarship` | 5 | 4 |

Do not divide onboarding_done event rows by signup_google/email rows: timestamp/session windows and event semantics are not yet reconciled, and repeat events may be present. These are **instrumentation-quality indicators**, not a conversion funnel. Cross-event user linking has not been authorized or demonstrated.

### `growth_events` observations
One `growth_bus_commissioned` event in the past 30 days, 0 distinct non-null user IDs and 1 distinct anonymous ID. This event bus cannot currently substantiate meaningful progress, conversion or cohort retention.

### Learn 3.0 canonical course inventory (read-only DB registration)
All nine entries registered at v1.0.0, pass mark 0.700, and `project_required=true`.

| Slug | Title | Registered lessons |
|---|---|---:|
| `agent-tool-design` | Agent Tool Design | 10 |
| `ai-agents-fundamentals` | AI Agents Fundamentals | 12 |
| `ai-automation-fundamentals` | AI Automation Fundamentals | 10 |
| `ai-content-production` | AI Content Production | 12 |
| `backend-engineering` | Backend Engineering | 13 |
| `html-and-css` | HTML and CSS | 14 |
| `linux-for-developers` | Linux for Developers | 13 |
| `machine-learning-foundations` | Machine Learning Foundations | 16 |
| `python-fundamentals` | Python Fundamentals | 13 |

This is the *registered version table* inventory, not proof that there are no additional courses bundled in source or editor drafts. All nine require content/rights/visual/progression assessment. Existing enrollments: 16, sessions: 19; assessment attempts: 0; completions: 0; not proof of zero demand. No course was newly published in this session.

### Growth OS
`growth_runs`: 41 paused, 4 completed. A completed scheduler or run state is not evidence of provider delivery. Do not create a duplicate operator.

## Safe reproducible SQL

```sql
-- Events and sessions, NOT people. Repeat over windows 7, 30, 90 days.
with windows(days) as (values (7), (30), (90))
select w.days, a.kind, coalesce(a.name, '') as event_name,
       count(*) as event_rows,
       count(distinct nullif(a.session_id, '')) as session_ids
from windows w
join public.analytics_events a on a.at >= now() - make_interval(days => w.days)
group by w.days, a.kind, a.name
order by w.days, event_rows desc;

-- Durable learning outcomes: server-side tables, no document bodies.
select (select count(*) from public.learn_enrollments) as enrollment_rows,
       (select count(*) from public.learn_learning_sessions) as learning_sessions,
       (select count(*) from public.learn_lesson_progress where passed is true) as passed_checkpoint_rows,
       (select count(*) from public.learn_assessment_attempts where passed is true) as passed_assessment_rows,
       (select count(*) from public.learn_course_completions) as completion_rows;

-- Growth worker state, not email/platform receipts.
select status, count(*) as run_rows
from public.growth_runs group by status order by run_rows desc;
```

## Decision and next implementation
1. M01: reconcile event permissions and stable event IDs, source/consent schema, identity mapping, repeat-event deduplication, and meaningful progress before any conversion claim. Review RLS and retention; never extract raw private payloads.
2. M06: for each of the nine registered courses inspect actual lesson content, outcomes, illustrations, accessibility and progress compatibility. Run first authentic checkpoint/assessment/project acceptance before batch publishing. Deduplicate 100 proposed short courses against these concepts and any source-bundled additions.
3. M12: inspect the existing disabled Completion Recovery and provider receipts; do not create new growth runs or report 41 paused as 41 failed external sends.
4. M15: production-ready dashboards require cohort eligibility/consent rules, a defined weekly meaningful-progress event, minimum cohort suppression, server truth and cross-source reconciliation.

Status: **IN_PROGRESS / evidence only**. No migrations, tests, authenticated learning journey, published courses or production releases performed.
