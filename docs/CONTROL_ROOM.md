# Control Room expansion (M4 extension)

The M4 Control Room (`docs/M4_CONTROL_ROOM_OPERATING_INTELLIGENCE.md`) is extended, not replaced. `/admin/control-room` keeps its M4 shell and
adds nine sections, each read from real tables through one SQL read model, each rendered in its own Suspense boundary.

## Sections and read models

| Section | SQL function (0100-0103) | View model |
|---|---|---|
| Opportunity intelligence | `control_room_opportunity` | `src/lib/control-room/sections/opportunity.ts` |
| Verification | `control_room_verification` | `sections/verification.ts` |
| Billing (aggregate only) | `control_room_billing` | `sections/billing.ts` |
| Learning (+ course quality gate) | `control_room_learning` | `sections/learning.ts`, `course-quality.ts` |
| Career | `control_room_career` | `sections/career.ts` |
| Mastery | `control_room_mastery` | `sections/mastery.ts` |
| Growth and authority | `control_room_growth` | `sections/growth.ts` |
| Search and discovery | `control_room_discovery` (+ sitemap counts from `src/lib/discovery`) | `sections/discovery.ts` |
| Platform health | `control_room_platform` | `sections/platform.ts` |

Every function is `SECURITY INVOKER`, read only, service role only. Indexes for the new queries are in `0104`.

## Honesty rules (enforced in SQL and in the view models)

- Each metric runs through `control_room_probe`. A missing table (unapplied migration, unbuilt workstream) returns `not_connected` with the missing
  names; it is never a zero. Any other failure becomes `unavailable: <reason>` for that metric only.
- Recurring billing tables (0036) are feature-detected: when absent the tile says "recurring billing not enabled".
- Search Console and public API usage are shown as "not connected" unless a ledger exists. Nothing is invented.
- Aggregates only. No user ids, emails or free text in any output. User-derived breakdowns pass `control_room_floor_rows` / `control_room_floor_n`
  with a k-anonymity floor of 5: buckets below 5 are removed (not merged), their number is reported, and a total is published only when nothing was hidden.
  The TypeScript builders re-apply the floor, so a misbehaving database cannot leak a small bucket.
- Each tile carries definition, window, source table, as-of time and a confidence/caveat line.
- Experiment guardrail status comes only from the latest recorded analysis; "none recorded" is never shown as "clear".

## Isolation, access, accessibility

- Admin check is the existing `adminOnly`; loaders run server side. Page: Suspense per section, per-section timeout (`DEFAULT_TIMEOUT_MS` 8 s)
  and error isolation: a failing section renders `unavailable: <reason>` without affecting the others.
- API: `GET /api/admin/control-room/sections` and `/sections/[section]` (admin, `no-store`); unknown section is 404, a failing section is 200 with `state: "unavailable"`.
- Tables have captions and header cells, status is text plus an icon never colour alone, sections are navigable by a skip-nav list.
- The course quality gate reuses `auditCourses`; above `CROSS_COURSE_LESSON_LIMIT` lessons the quadratic cross-course duplicate check is skipped and the tile says so.

## Tests

- Unit: `tests/unit/controlroom-*.spec.ts` (model, loader isolation, sections, k-anonymity, honest-missing states, SQL contract, SSR render).
- SQL: `tests/sql/controlroom-core.sql`, `tests/sql/controlroom-sections.sql` (fixture rows, asserted results). Run by `scripts/rehearse-migrations.sh`.
- Browser: `tests/controlroom-sections.spec.ts` (offline shell, closed API). No admin session exists in the e2e harness, so authenticated rendering is covered by the SSR unit spec.
