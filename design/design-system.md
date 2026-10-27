# Providia Global Design System v2

This document is the implementation companion to `design/brand-os.md`. Brand authority lives in the Brand OS; tokens map into `src/app/globals.css`.

## Principle

**One world. Your path.** Product identity stays fixed while information adapts to explicit context.

## Core tokens

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| Background | `#F5F6F4` | `#090D0B` | Page ground |
| Surface | `#FFFFFF` | `#121815` | Cards/sheets |
| Surface 2 | `#ECEFEC` | `#1A221E` | Grouped fills |
| Ink | `#0D1310` | `#EEF3F0` | Primary text |
| Ink 2 | `#3F4943` | `#B7C1BB` | Secondary text |
| Ink 3 | `#5C6660` | `#8F9A94` | Captions |
| Accent | `#0A7A5A` | `#3CD6A3` | Providia action/identity |
| Accent soft | `#E2F1EA` | `rgba(60,214,163,.14)` | Soft verified/action state |
| Warning | `#9A4705` | `#F5AE6B` | Factual caution/deadline |
| Danger | `#B42318` | `#FF8F80` | Warning/destructive only |
| Focus | `#0A7A5A` | `#5FE3B7` | 3px focus ring |

Never hard-code market colours. Sponsored content is labelled sponsored and does not borrow verification semantics.

## Typography

Use the existing UI family for dense forms, opportunity data and mobile product. Display typography may be larger/tighter but must survive multilingual expansion and 200% text zoom. Use tabular numerals for scores, money, dates and countdowns.

Recommended product scale: display 56/60, large title 34/40, title 28/33, title 22/28, headline 17/22, body 17/24, callout 15/21, footnote 13/18. Treat values as responsive tokens, not fixed assumptions.

## Shape and depth

Spacing follows the existing 4pt rhythm. Reusable brand geometry is Path, Open Arc, Guiding Star, Match Ring and Window. Standard controls remain practical; distinctive geometry is used selectively so recognition does not become clutter.

## Components

- **Buttons:** one dominant primary action per decision area; immediate press feedback.
- **Fields:** labels remain visible, help is specific, errors describe repair.
- **Phone:** international calling code selector; never permanent `+234` or any inferred country.
- **Names:** use a single full/preferred-name field unless a legal workflow requires parts.
- **Addresses:** country-aware optional fields; no universal ZIP/state model.
- **Opportunity card:** title, meaningful context, deadline, fit/readiness if justified, trust state.
- **Match Ring:** number + label + explicit reason list; never unexplained precision.
- **Trust:** Verified by Providia / Needs verification / Warning / Sponsored are visually and semantically distinct.
- **States:** loading, empty, error, offline and success are designed states, not afterthoughts.

## Accessibility

Target WCAG 2.2 AA. Minimum 44px interactive targets, visible focus, semantic names/headings, colour-independent state, reflow at 200%, reduced-motion equivalents, logical screen-reader order and RTL-safe logical layout.

## Global examples

Canonical design-system examples are market-neutral. Country/qualification examples live in localization fixtures and tests, where their scope is explicit.
