# Test and acceptance matrix

## Production baseline

Production head `74fa000`: npm install PASS; TypeScript PASS; lint PASS; build PASS; production start PASS; Playwright FAIL (57). Landing/public-route smoke passed. Authenticated production, provider payments, real MCP clients, and production migration replay were not executed in this audit.

## PR #34 progression

| Run | Head slice | Expected | Unexpected | Flaky | Skipped | Result |
|---|---|---:|---:|---:|---:|---|
| `44309386080` | initial reconciliation | 2,957 | 20 | 0 | 48 | FAIL |
| `44471576864` | first acceptance repair | 2,974 | 7 | 1 | 43 | FAIL |
| `44476644287` | second acceptance repair | 2,980 | 2 | 0 | 43 | FAIL |

The final two failures were false negatives in the partner migration harness: valid `REVOKE EXECUTE` ACL syntax and compact/explicit safe PostgreSQL `search_path` syntax. The assertions now accept only semantically safe forms and grouped service-role grants.

## Current exact-head scope

- TypeScript, lint, production build, production startup.
- Unit, desktop, and mobile Chromium projects.
- Readiness value/text/ARIA bounded at 100.
- Dedicated Application Passport route; Opportunity Passport preserved.
- Five-tab navigation and contextual-route active state.
- Onboarding intent selection.
- Learn reader order and fixtures.
- Accessibility contrast, target size, reduced motion, and persistent-network settling.
- Discovery breadcrumb structured data.
- Partner migration ACL, allowlist, RLS, and `SECURITY DEFINER` search-path constraints.
- Official-page structured metadata extraction: allowlisted meta fields and bounded JSON-LD; malformed/arbitrary scripts excluded.

Current head must complete CI before it is accepted. Real authenticated production journeys, live Paystack purchase/refund flows, production migration application, ChatGPT/Claude MCP clients, and commercial outcomes remain separate commissioning gates.
