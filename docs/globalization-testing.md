# Globalization Testing

## Personas

A. Worldwide anonymous — no citizenship or education context; worldwide-neutral output.
B. Nigeria / WAEC-JAMB path — relevant Nigerian evidence only when applicable.
C. India / CBSE — CBSE/grading, no Nigerian fields.
D. India / IB — IB retained; do not force CBSE/JEE.
E. United States — GPA; SAT/ACT only when an opportunity requires them.
F. UK / A-levels — A-level terminology; no generic SAT.
G. Arabic RTL — RTL direction/layout without pretending an unauthored translation exists.

## Required gates

- translation stress at +30%/+50%;
- country/context swap without changing brand identity;
- motion disabled;
- 320, 360/375, 390/430, tablet, desktop and wide desktop;
- light/dark;
- keyboard, focus, screen-reader structure and 200% text zoom;
- visual snapshots for homepage, Explore, opportunity, onboarding, profile, search, dashboard and mobile nav;
- production smoke only against the exact deployed SHA.

Pure education/localization rules are covered in `tests/unit/localization-global.spec.ts`.
