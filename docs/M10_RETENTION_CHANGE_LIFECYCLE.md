# M10 — Retention & Change-Driven Lifecycle

Status: **IN PROGRESS**

## Frozen parent

M10 starts from the production-accepted M9 release:

`ca91f2f695d2868626db41cafc94d2592fa93898`

Implementation branch:

`milestone-10-retention-lifecycle`

## Purpose

M10 makes Providia useful after the first discovery/application session by bringing a student back for real product-state changes, not generic engagement spam.

The retention loop is:

`Save / Start → Observe change → Explain why it matters → Return to the right surface → Act`

M10 owns intentional return usage driven by opportunity lifecycle and student application state.

## Locked M10 scope

- saved opportunities and eventually saved searches;
- deadline movement and deadline-risk reminders;
- opportunity opening/reopening and new-cycle signals;
- eligibility-relevant changes;
- material-change signals from the existing M3 provenance/change system;
- personalized in-product digest/reactivation derived from product state;
- email/push delivery only when the existing consent/preferences contract permits it;
- deterministic deduplication, relevance and frequency controls;
- measurement of intentional return usage.

## First bounded slice — lifecycle signal compiler

The first slice establishes the deterministic contract before any new outbound channel is added.

It compiles product-state changes into lifecycle notices only when:

- the opportunity is saved or already has an application relationship;
- the signal is one of the explicit M10 lifecycle kinds;
- the signal contains enough evidence to explain what changed;
- a stable event identity can prevent duplicate nudges.

The compiler never changes M7 priority, M8 readiness, M9 execution order or public ranking.

## Explicit non-goals / later boundaries

M10 does **not** implement:

- M11 Funding Newsroom, editorial news feeds, authority reports or broad news publishing;
- M12 Scam Intelligence expansion;
- M13 global CRM/creator/affiliate/growth automation;
- provider marketplace/sales systems;
- autonomous outbound campaigns unrelated to a student's saved/tracked state;
- engagement bait, fake urgency, probability claims or commercial priority boosts.

## Acceptance direction

M10 closes only when return behavior is intentional and measurable. The eventual gate is not notification volume; it is whether users return because a real saved/tracked funding state changed and can understand why they were brought back.

For this first slice:

1. branch roots exactly at the production-accepted M9 release;
2. lifecycle signal compilation is deterministic and deduplicable;
3. only saved/tracked opportunities produce lifecycle notices;
4. deadline, opening/reopening, eligibility and material-change signals remain semantically distinct;
5. warning listings are described neutrally and never promoted as priority;
6. no email/push sending is introduced yet;
7. no M11+ implementation appears in the diff;
8. exact-head CI must pass before the slice can advance.
