# Providia product design language (M17)

Extends `design/design-system.md` (v1.0: calm, clear, one green) and `design/motion-system.md`. Nothing here changes an existing token or primitive. Tokens: `design/tokens-product.css`. Utilities and keyframes: the "Product layer" block at the end of `src/app/globals.css`. Applied to Home (Mission Control), the Career Twin page and the app shell only.

## Principles

1. **One green, one amber, never red for urgency.** Deadlines are amber and factual; red stays for warning listings and destructive actions.
2. **Say it in words first.** Level, urgency and state are always written ("Practised", "3 days left", "done"). Colour, icon and position only reinforce.
3. **Motion explains a change, then stops.** Only `transform` and `opacity`. Nothing loops except the skeleton shimmer; urgency never pulses.
4. **Honest empty states.** An empty or unavailable note says why, then offers one next step. Never placeholder data.

## Type roles

| Role | Class | Spec | Use |
| --- | --- | --- | --- |
| Eyebrow | `.pv-eyebrow` | 12/16, 600, 0.07em, uppercase, ink 3 | "Your next step", group labels |
| Section title | `.pv-section-title` | 20/26, 700, -0.02em | Every module heading (h2) |
| Meta | `.pv-meta` | 13/18, 450, ink 3 | Sources, "why", dates |
| Figure | `.pv-figure` | 34/38, 720, tabular | Big numbers |
| Large title | existing `LargeTitle` | 34/40 | Page title |

## Space and rhythm

4-point scale from `tokens.css`; product pages add roles: `--pv-gap-card` 16, `--pv-gap-block` 24, `--pv-gap-section` 40 (56 desktop), `--pv-pad-card` 20 (24). Cards are `rounded-xl bg-surface shadow-1`; the hero (next step) uses `shadow-2`. Touch targets 44px or more.

## Colour roles

| Role | Token | Notes |
| --- | --- | --- |
| Urgency calm / soon / now | `--pv-urgency-*` (soon and now are the warning pair) | Amber only; a stated date only |
| Evidence level fill / track / target | `--pv-level-fill`, `--pv-level-track`, `--pv-level-target` | One accent for the filled steps; level is also a word |
| Readiness label | Badge tones: success (Ready), info (Building), warning (Needs evidence), danger (Missing skill) | Existing tones |

Dark mode is the existing tuned set (surfaces step up, accent brightens); the product tokens alias it. **High contrast:** `@media (prefers-contrast: more)` raises captions to ink 2, hairlines to visible lines and the level track. Axe serious and critical checks run on Home and the Twin page in light and dark at 375px and desktop (`tests/twin-home.spec.ts`).

## Motion that communicates state

| State | Behaviour | Where |
| --- | --- | --- |
| Course progression | Meter eases to the new value (420ms, ease-out) | `Meter` in Continue learning, Applications |
| Skill level change | Ladder steps fill with a transform (`.pv-seg`) | `LevelLadder` |
| Readiness change | Coverage meter eases FROM the value this browser last saw, with "Up 5 points since you last looked here" | `GoalCard` via `useRemembered` |
| Deadline urgency | Within 3 days a thin amber rule draws in once (`.pv-rule`), then stays still; chips tint amber | `UrgencyChip`, `DeadlineList` |
| Proof acquired | One check draws in (`.pv-stamp`, 480ms) for proof from the last 14 days; no confetti, no sound | `Stamp` in Proof |
| Entrance | Existing `.pv-enter` (8px rise, 45ms stagger) | Next-step card |

Reduced motion (OS setting or Quick Panel): the global rule collapses transitions to 1ms; the check and rule are shown at once; the card-to-article shared element is off. Focus: the global 3px focus ring, 2px offset, unchanged. Skeletons: `HomeSkeleton` mirrors the layout; the Twin page has a matching three-block skeleton.

## Primitives (additive, `src/components/ui/`)

| Primitive | Purpose |
| --- | --- |
| `Section` | Titled module with optional single action and a source line; card or bare surface; `data-testid="sec-<id>"` |
| `SourceNote` | "From Career Intelligence · as of 24 Oct" (date only when the source recorded one) |
| `Meter` | Progress that can ease from a previous value |
| `LevelLadder` | Six-step evidence level with the target outlined; accessible name states both |
| `UrgencyChip` | Days left, amber at most; "No closing date stated" when unknown |
| `Stamp` | Proof-acquired check |
| `Empty` | Compact honest empty or unavailable note with one action |

## Migration guide for the other new surfaces

Do not restyle in bulk. When a page is next touched:

1. Replace ad-hoc `h2` + card markup with `Section` (keeps heading, spacing and `aria-labelledby` consistent).
2. Replace local chips of days-left with `UrgencyChip`; replace red deadline styling with the amber roles.
3. Show skill levels with `LevelLadder` plus the word; drop colour-only level badges.
4. Replace local progress bars that animate width with `Meter` (or `FillBar` when there is no previous value).
5. Use `.pv-eyebrow`, `.pv-section-title` and `.pv-meta` instead of repeating arbitrary `text-[13px]` stacks.
6. Write empty states with `Empty`: why it is empty, one next step. If a module could not load, say so; do not show "none".
7. Check: axe at 375px, reduced motion, dark mode, 200% text.
