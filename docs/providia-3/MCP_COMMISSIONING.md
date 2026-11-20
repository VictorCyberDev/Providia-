# MCP commissioning

Track every gate independently. A working endpoint is not a public-directory approval.

| Gate | Status | Evidence / remaining |
|---|---|---|
| Server built | PASS | Stateless read-only Streamable HTTP implementation in `src/lib/mcp/server.ts`. |
| Public route implemented | PASS | `POST /api/mcp`; GET/DELETE return 405. |
| Catalogue consistency | STAGED | Route now loads `getRuntimeOpportunities()`, the same live Supabase-plus-editorial runtime catalogue used by production discovery. Static-catalogue drift is regression-tested. |
| Protocol unit tests | PASS ON PRIOR HEAD / CURRENT CI PENDING | Initialization, notifications, tool discovery, modern header matching, origins, valid/invalid calls, filtering, eligibility caveats, and analytics privacy are covered. |
| Deployed exact change | NOT DEPLOYED | PR #34 remains draft. |
| Production endpoint smoke | NOT RUN FOR THIS HEAD | Requires authorized deployment first. |
| ChatGPT private connection | NOT VERIFIED | Must execute real initialization, tools/list, and tools/call from ChatGPT after deployment. |
| Claude connection | NOT VERIFIED | Must execute the same client flow from Claude after deployment. |
| Rate-limit production behavior | NOT VERIFIED | Code/path inspection is insufficient; observe deployed responses and limits. |
| Public listing submitted | NOT SUBMITTED | Eligibility and materials remain. |
| Public listing approved | NOT APPROVED | Never infer approval from submission. |

## Trust boundary

MCP exposes public opportunity records only. Runtime normalization excludes rejected/expired records and records without adequate official-source structure. The MCP layer additionally excludes warning-trust entries and closed deadlines, returns provenance, and labels eligibility as a listed-rule comparison rather than a decision.

## Release acceptance

1. Exact-head CI green.
2. Authorized deployment with rollback.
3. Production initialization and tool discovery verified.
4. Valid, invalid, expired, warning, and not-found calls verified.
5. Real ChatGPT and Claude client evidence recorded.
6. Analytics confirmed to record only coarse platform, tool name, and success—not arguments or conversation text.
