# Runtime catalogue hung-response check, December 4, 2026

Disposable loopback only. No browser, Supabase account, remote deployment, production request, workflow or package install. At a checkout that contains exact `c631ca661d6fe2220919eb60b59180e9e7a91f02`, run under Node 22.13+ or 24:

```sh
node docs/qa/catalogue-hung-response-20261204/transport-harness.cjs
```

If a normal Git history is unavailable, pass a file containing the unchanged exact `src/data/runtime.ts` as the first argument. The harness hashes those bytes and extracts only `collected()` and `getRuntimeOpportunities()` as TypeScript. Node strips the types; the unrelated normalizer and bundled catalogue are substituted with explicit synthetic values. Calls use a real ephemeral loopback HTTP server and Node fetch, not a fake timer or error injection. The process exits nonzero on missing assertions.

Observed locally on Node 24.22.3 for the same transport source:

| Loopback provider behavior | Elapsed | Upstream requests | Exact inventory |
| --- | ---: | ---: | --- |
| Connection accepted; no response headers | 20.009 s | 1 | Bundled fixture only |
| HTTP 200 headers and partial JSON delivered; body never finished | 20.007 s | 1 | Bundled fixture only |
| Two sequential healthy calls | 0.021 s total | 2 | Runtime fixture + bundled fixture on each call |

Both failure paths logged real `TimeoutError`. The shared wrapper passes `cache: "no-store"` and `AbortSignal.timeout(20_000)`. Both limits were observed under Node with the application transport source, not through Next.js or a public proxy. The healthy pair proves no memoization in two direct invocations; the source independently makes Next's fetch no-store. It does not prove browser, CDN, proxy, Next platform or Render timing. The production host may impose separate timeouts.

In the draft route source, React `cache()` is used specifically to share the topic catalogue snapshot between metadata and the page within a request. It is not a persistent data cache. The search route uses an ordinary per-render runtime call. The earlier Chromium proofs are separate: visible no-JS routes and actual HTTP 404 under [healthy fixture](https://github.com/VictorCyberDev/Providia-/actions/runs/47233933282), and no false fixture plus native fallback under [HTTP 503](https://github.com/VictorCyberDev/Providia-/actions/runs/47234563685). Neither tested hung-provider HTML TTFB.

## Separate follow-up decisions

A genuinely hung provider can delay the meaningful server-rendered route until the transport timeout; this is not a public performance benchmark. Non-closing topics require three open items for indexing. The current transport returns the same empty runtime list after a timeout as after a healthy empty result; a topic that relies on live listings to reach the inventory threshold can therefore temporarily emit noindex during an outage. This is a code-path risk, not observed search-engine behavior. Before changing the global cap or indexing rules, preserve public fallback, introduce an explicit health distinction, and test healthy, healthy-empty and unavailable snapshots separately. If using a last-known-good public snapshot, expire/stale-label it, never mix private data, and enforce date/open-status and canonical policies.
