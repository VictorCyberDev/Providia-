# Providia Global Brand OS — M0 Baseline

Baseline captured 2026-10-27 before implementation.

## Authority

- Default/production branch: `claude/modest-pascal-y5o1bu`
- Starting commit: `d316dc7860415e76f057316038e24a17de6c79f8`
- Starting Git tree: `aafc06a800c8d88aa4f2270b0aac8dbdcd8232eb`
- Starting production deployment: Vercel `dpl_4Pzzhq4RJwTmFECHJ5TtPSZzCtdN`
- Production domain: `https://providia.app`
- Parallel database reconciliation is intentionally out of scope for this branch.

## Confirmed strengths to preserve

- Existing single-stroke P and four-point star assets.
- Providia Green token (`#0A7A5A` in light mode) and brighter dark expression.
- Warm neutral surface system, dark mode, semantic trust colours and focus styling.
- Existing source/provenance concepts, official-source links and checked-date language.
- Existing app shell, opportunity cards, search, discovery, currency utilities, analytics and accessibility foundations.

## Confirmed defects at baseline

1. Normal landing can display a blocking cold-open animation.
2. Hero contains `built in Nigeria` on the global homepage.
3. Landing story uses `Local first` and `Local · Africa · Global` as the generic hierarchy.
4. Anonymous public discovery falls back to Nigeria in landing sections.
5. `src/proxy.ts` copies `x-vercel-ip-country` into `pv_country`; client code then treats it as viewer country.
6. Global demo copy contains Nigeria-specific names and academic assumptions.
7. Design-system examples include `NG +234`, JAMB and Nigeria-shaped defaults.
8. Education/profile architecture historically collapses country and education context too aggressively.

## Non-negotiable repair direction

Anonymous means **Worldwide**. Location signals must never become citizenship, residence, nationality or education facts. Explicit profile context may personalize ranking. Education-system rules are structured independently from nationality. The immutable Providia brand remains global while useful information adapts.
