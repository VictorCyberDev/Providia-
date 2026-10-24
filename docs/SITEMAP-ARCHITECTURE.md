# Sitemap architecture

Added in R0. Short on purpose.

## What is canonical

`/sitemap.xml` is the one canonical sitemap. It is a flat `urlset` (not a sitemap index) that lists every indexable URL exactly once. It is the only sitemap named in `robots.txt` and the one submitted to Search Console.

- Route: `src/app/sitemap.ts`, prerendered at build time. It changes only when the site is deployed.
- Source of truth: `buildSitemapSegments()` in `src/lib/search/sitemaps.ts`. `/sitemap.xml` is the flattened result of that builder.
- Contents: core pages and guides, indexable discovery pages (topic hubs, country hubs, taxonomy pages), and one evergreen programme URL per current programme. Pages that are `noindex`, warning listings and faceted or search URLs are excluded.
- Limit: a flat file holds up to 50,000 URLs. If the site approaches that, switch `/sitemap.xml` to a sitemap index and update this file.

## Segment routes

`/sitemaps/core.xml`, `/sitemaps/discovery.xml` and `/sitemaps/programmes-N.xml` (`src/app/sitemaps/[segment]/route.ts`) are per-segment views of the same builder. They are not listed in `robots.txt` and are not submitted anywhere. They stay live so that URLs which were once advertised do not start returning 404. Their union always equals `/sitemap.xml` (checked by `tests/unit/r0-sitemap.spec.ts`), so they cannot diverge from it.

## robots.txt

`src/app/robots.ts` emits exactly one `Sitemap:` line, `{SITE_URL}/sitemap.xml`.

## Checks

- `tests/unit/r0-sitemap.spec.ts`: every URL appears once, segments union to the flat sitemap, robots names only `/sitemap.xml`.
- `node scripts/verify-sitemap.mjs <baseUrl>` against a running production build: every URL is listed once, returns 200 without a redirect, is not `noindex`, and canonicalises to itself.

## Changing it

Add URLs through `buildSitemapSegments()`, never by editing a route. A new indexable page type needs a decision in `surface-compiler.ts` first, so it is not listed and `noindex` at once.
