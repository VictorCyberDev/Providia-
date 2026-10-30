# Claude Scheduled Task Setup

Create exactly these two recurring tasks first.

## Task 1 — Providia Daily Reach Engine

- Frequency: Daily
- Time: 06:30
- Timezone: Africa/Lagos
- Model: Sonnet 5.5
- Effort: Medium

Prompt:

> Work in the connected Providia repository `VictorCyberDev/Providia-`. Read `docs/growth/reach-engine/README.md`, then read and execute `docs/growth/reach-engine/DAILY_REACH_ENGINE.md` as the authoritative mandate for this run. Read/update `docs/growth/reach-engine/STATE.md` exactly as instructed. Do not substitute a generic social-media plan. Operate the Reach Engine end-to-end using only capabilities already included in my Claude subscription, existing Providia infrastructure, and free/native connectors. Do not activate or require a new paid tool. If a publishing capability is unavailable, produce the final READY-TO-POST handoff instead of stopping. Treat Providia as global by default. Optimize for qualified reach -> signup -> activation -> paid conversion, not views alone.

## Task 2 — Providia Weekly Growth Strategist

- Frequency: Weekly
- Day: Sunday
- Time: 20:00
- Timezone: Africa/Lagos
- Model: Sonnet 5.5
- Effort: High

Prompt:

> Work in the connected Providia repository `VictorCyberDev/Providia-`. Read `docs/growth/reach-engine/README.md`, `docs/growth/reach-engine/STATE.md`, then read and execute `docs/growth/reach-engine/WEEKLY_GROWTH_STRATEGIST.md` as the authoritative mandate. Review the real previous seven days of performance and decide what to SCALE, KEEP TESTING, FIX, KILL or PAUSE. Update the compact state file as instructed. Do not create another generic marketing report or feature roadmap. Preserve Providia's global-by-default positioning and the zero-new-paid-tool rule. Optimize for activated users and real paying users rather than vanity reach.

## First-week rule

Do not create a third recurring task yet.

After seven days, the Weekly Growth Strategist must explicitly decide whether a separate lightweight engagement task is justified by both:

1. enough comment/message volume to require another cadence; and
2. enough Claude usage headroom to justify another recurring session.

Until then, comment triage and recent-performance analysis remain inside the Daily Reach Engine.

## Manual setup boundary

These schedules must be created inside Claude's Scheduled Tasks UI. The repository contains the authoritative operating instructions so the scheduled prompts themselves remain compact and usage-efficient.

## Production release marker

2026-10-30: production database reconciliation and acceptance completed before the controlled release trigger.
