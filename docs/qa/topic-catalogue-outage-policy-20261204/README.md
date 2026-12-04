# Topic-catalogue availability and crawl policy

**Isolated reproduction and policy prototype only.** No production data, Next route, middleware, sitemap, cache, deployment, or search submission was changed. Runs with Node v24.22.3 without installing dependencies or calling an external service:

```sh
node docs/qa/topic-catalogue-outage-policy-20261204/verify.cjs
```

This hash-pins the exact catalogue reader, opening-date policy, topic definitions, and topic metadata source from `8a374b983975dd331ba7c1a9937f32cf5efc3bcc`. It extracts the real metadata/count/transport functions and uses standard in-memory fixture boundaries for transport, clock, catalogue rows and taxonomy. It is not an actual Next HTTP rendering or a test of metadata/status synchronization. Fixture identifiers/hosts are fictional.

## Verified symptom

For the exact `undergraduate` topic rule, one otherwise qualifying editorial item and two current collector items yield no `noindex` directive. With the same date and editorial floor, an honestly empty collector yields `noindex, follow`. Replacing the collector’s successful empty response with HTTP 503 or a transport exception yields the same `noindex` and canonical, because `collected()` reduces both failures and empty to an array. Calendar metadata still does not fetch the collector and invalid topic metadata checks its slug before fetching. Expired, future-opening and wrong-category fixture rows did not supply the qualification count. An earlier separate actual loopback [timeout reproduction](https://github.com/VictorCyberDev/Providia-/blob/fe4e636d5e03f51951c2f7f5dcc5c41ff234c0d7/docs/qa/catalogue-hung-response-20261204/README.md) measured approximately 20 seconds before fallback; neither that run nor this one demonstrates live Google deindexing or Next’s complete response timing.

Country routes also decide from the collapsed runtime array, including recognition of runtime-only country slugs and a separate own-opportunity requirement. That surface is not replayed here; do not blanket-change it or assume an unknown dynamic slug during outage is a permanent 404.

## Tested policy, not wired to Next

First explicitly classify healthy (successfully parsed current inventory, which can be empty), unavailable (upstream/protocol/timeout failure) and unconfigured. Never infer health from the number of opportunities. Keep existing healthy thresholds and the separate editorial-calendar policy. On a brief outage, produce `503` with bounded `Retry-After: 300` and `Cache-Control: no-store` for dependency-required canonical pages, not a fabricated inventory, `200 noindex`, `200 index` based on unknown supply, redirect, or synthetic awards. On an independently evidence-qualified editorial page, keep useful content and label limited coverage accurately; a boolean by itself is not proof. Preserve a known-invalid static topic as a real 404. Do not set different behavior by user agent. No stale runtime decisions or records are persisted. Eleven policy cases passed locally, including rejection of invalid input and no response plan containing listing data.

A Next App Router `page.tsx` cannot set that response status merely from `generateMetadata`. [Next Route Handler constraints](https://nextjs.org/docs/app/getting-started/route-handlers) prohibit putting a handler alongside a page at the same route segment. Do not replace this with an arbitrary throw, HTML noindex tweak, broad Proxy probe, or a duplicate 20-second request. An implementation must prove an authorized status-owning boundary and one request snapshot, preserve native navigation and true unknown-topic status, and prove HTML, `HEAD`, canonical, no-store, retry and sitemap behavior in a disposable environment before deciding on adoption. Distinguish deliberately configured editorial-only environments from unexpectedly missing runtime configuration. A truly timed outage needs its own check; a quick HTTP 503 is not a hung transport.

[Google Search Central on temporary unavailable responses](https://developers.google.com/search/docs/crawling-indexing/pause-online-business) advises brief actual 503 responses rather than noindex for temporary outages; do not sustain 503 indefinitely or expect metadata updates while returning it. Establish a bounded outage response, alarm and rollback separately. Instead of this adapter, maintaining a source-sealed, date-bounded downstream snapshot is another option only if verified expiry and authoritative correction/revocation are solved; this prototype does not ship a snapshot.
