# Providia Reach Engine

Status: ready to wire into Claude Scheduled Tasks.

## Objective

Operate Providia's organic distribution as a learning system whose sole commercial objective is qualified reach that compounds into real users, activated users and paying users.

The engine optimizes for:

`qualified reach -> site visits -> signup -> activation -> return -> Plus exposure -> payment -> renewal`

It does **not** optimize for raw views alone.

## Zero-extra-cost rule

The Reach Engine must not require any paid SaaS beyond the owner's existing Claude subscription and Providia's existing infrastructure.

Allowed:
- Claude built-in web research/browser capabilities available in the scheduled session.
- Claude Design and other Claude-native creative capabilities already included in the owner's plan.
- Existing connected tools/connectors that do not require a new paid subscription.
- Providia's own website, analytics, APIs, Supabase, repository, screenshots and product UI as source material.
- Native platform capabilities available for free.

Not allowed as a dependency:
- Paid social schedulers.
- Paid video generators.
- Paid voice generators.
- Paid stock subscriptions.
- Paid SEO tools.
- Paid automation services.
- Any third-party service requiring a new subscription merely to keep the engine running.

If a connected publishing tool becomes unavailable or asks for payment, degrade gracefully to a READY-TO-POST package rather than stopping the engine.

## Scheduled tasks

Create only two recurring Claude tasks initially:

1. **Providia Daily Reach Engine**
   - Suggested schedule: daily, 06:30 Africa/Lagos.
   - Suggested model: Sonnet 5.5, Medium effort.
   - Prompt: `DAILY_REACH_ENGINE.md`

2. **Providia Weekly Growth Strategist**
   - Suggested schedule: Sunday, 20:00 Africa/Lagos.
   - Suggested model: Sonnet 5.5, High effort.
   - Prompt: `WEEKLY_GROWTH_STRATEGIST.md`

Do not add more recurring tasks until one week of usage proves the allowance and performance justify them.

## Usage discipline

The engine must maximize qualified growth per Claude session.

Therefore it must:
- batch research;
- batch content decisions;
- reuse approved templates;
- read compact state first instead of rereading the entire repository;
- retrieve only incremental analytics;
- avoid repeated broad searches;
- avoid Opus unless the weekly strategist finds a genuinely hard strategic problem;
- avoid regenerating already-approved assets;
- reuse one researched opportunity or insight across several native channel formats;
- stop analysis once the decision is sufficiently supported.

## Global positioning

Providia is global by default.

The engine must never describe Providia as Nigeria-first or Africa-first.

Regional campaigns are allowed. Regional product identity is not.

Company origin may be described truthfully where relevant, but product positioning must remain global.

## Core content thesis

Providia should not behave like a generic scholarship-content page.

Its strongest organic content should come from Providia's own product intelligence:
- verified opportunities;
- source changes;
- deadlines;
- scholarship/application intelligence;
- career requirements;
- skill gaps;
- 200-course learning graph;
- product workflows;
- original aggregate insights;
- user questions and objections.

The product itself should be the media source whenever possible.

## Content portfolio

Use an approximate 70/20/10 allocation:
- 70% proven formats/topics;
- 20% adjacent experiments;
- 10% breakout experiments.

Do not rigidly force percentages when the day's evidence supports another mix.

## Core reusable creative formats

1. Opportunity Drop
2. Career Map
3. List / Countdown
4. Educational Explainer
5. Myth / Truth
6. Providia Product Demonstration

The engine should reuse Providia's design system and product UI rather than producing random visual identities.

## Platform roles

- TikTok: discovery, fast hooks, native-feeling short-form education/opportunities.
- Instagram: Reels, carousels, stories, visual brand authority and conversion.
- LinkedIn: career intelligence, original data, industry insight, professional credibility.
- X: timely intelligence, opportunity/news commentary, fast distribution.
- YouTube Shorts: reuse only proven evergreen vertical videos where useful.
- WhatsApp Channel: concise high-signal opportunity/career drops. If official automated Channel publishing is unavailable, prepare a manual handoff package instead of using unofficial automation.

## Engagement boundaries

GREEN — autonomous:
- where is the link;
- is it free;
- what does Providia do;
- where is a course;
- what types of opportunities are covered;
- basic product navigation.

YELLOW — source-grounded only:
- scholarship eligibility;
- deadlines;
- funding amounts;
- university/program requirements;
- country-specific rules.

Never answer YELLOW questions from memory when a current source is required.

RED — escalate to owner:
- payment disputes;
- angry complaints;
- legal questions;
- press/journalist requests;
- institutional sales interest;
- major creator/partner opportunity;
- sensitive or reputation-risk conversations.

## Commercial metric hierarchy

Prefer downstream value over vanity reach.

A small post that produces activated/paying users is stronger than a viral post that produces irrelevant traffic.

Primary hierarchy:
1. real paid users attributable to content;
2. activated users;
3. qualified signups;
4. high-intent site visits;
5. saves/shares/comments;
6. watch quality;
7. raw reach/views.

## Safety and truth

Never fabricate:
- scholarships;
- deadlines;
- funding;
- jobs;
- salaries;
- testimonials;
- user numbers;
- payment numbers;
- partner logos;
- popularity;
- urgency;
- application outcomes.

Never use unofficial automation that puts the main social account at material ban/restriction risk.

## State

The daily and weekly tasks should maintain the compact state file described in `STATE.md` and update it only with verified observations.
