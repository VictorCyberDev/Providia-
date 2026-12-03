# Design System V3 — baseline

Sources: `design/tokens.css`, `design/tokens-product.css`, `src/app/globals.css`, and existing primitives.

Rules: one hierarchy and obvious primary action; avoid nested-card grids and decorative glass; mobile-first; keyboard, increased text, reduced motion, slow network, loading, empty, and error states are mandatory; target 44px interactions where practical.

Progress uses one canonical unit per boundary. Intelligence readiness is 0–100; `FillBar` receives 0–1. “Application Passport” and “Opportunity Passport” are distinct products.

Flagship acceptance requires mobile/desktop screenshots, axe serious/critical pass, keyboard traversal, no horizontal overflow, and visual comparison.

## Approved direction: Expressive Learning & Work (C)

Owner selected C on December 3, 2026. Keep the existing P/star and Providia Green; use soft blue for practice or learning context and amber for work context on this homepage, alongside words so color never conveys the only meaning. These accents do not redefine warning or information semantics elsewhere. Prefer original diagrams that explain content, real navigable next steps, and meaningful progress. Use the existing type hierarchy and tokens, and keep video optional. No new runtime dependency. Apply incrementally; signed-in flows, all public pages, full visual evidence and release validation are separate acceptance gates.

The second slice applies the same direction to Home next action, Explore, Opportunities, Career and Pricing. It preserves route destinations, learner state, plan allowances, payment gates and eligibility calculations. Pricing does not imply institutional authorization to use official stationery. Work is staged until app/browser verification passes; no production acceptance is implied.
