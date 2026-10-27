# Global / Local Content Governance

Every public content surface belongs to one or more explicit classes:

- `GLOBAL`: valid without market assumptions.
- `LOCALE`: language/formatting behavior.
- `MARKET`: market-specific guidance or commercial reality.
- `EDUCATION_SYSTEM`: qualification/exam guidance.
- `DESTINATION`: host/destination information.
- `PERSONALIZED`: derived from explicit user profile/context.
- `LEGAL`: required corporate/jurisdiction/payment/privacy truth.

Market- or education-specific content cannot silently enter `GLOBAL` surfaces. Legal facts are not removed to make the brand appear international.

## Nigeria contamination safeguard

`scripts/check-global-content.mjs` scans designated global source files for Nigeria-specific defaults such as Nigeria/Nigerian/JAMB/WAEC/NECO/+234/NGN/Africa-first/Local · Africa · Global. Intentional scoped examples require an inline `globalization-allow` marker. Market, legal and fixture files are outside the GLOBAL scan by design.
