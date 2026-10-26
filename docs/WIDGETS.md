# Embeddable widgets (M24)

Four server-rendered, iframe-able pages of public, source-checked data that a partner can put on their own site with one `<iframe>`. Read only, no cookies, no third-party requests, small, responsive and accessible, each with a visible "Powered by Providia" link.

Code: `src/domain/partners/widgets.ts` (rules and protocol), `src/lib/widgets/{data,render,handler,keys,ratelimit,snippet,server}.ts`, routes `src/app/(web)/embed/v1/[widget]/route.ts` and `.../embed.js/route.ts`, `src/app/api/embed/v1/snippet/route.ts`, pages `/partners` and `/partners/widgets`, migration `0079`. Tests: `tests/unit/widgets-security.spec.ts`, `widgets-data.spec.ts`, `tests/sql/partners-widgets.sql`.

## URL scheme (versioned)

```
/embed/v1/opportunities   verified, open listings, nearest deadline first
/embed/v1/funding         the same listings, fully funded first, with the amount as published
/embed/v1/readiness       documents that open verified listings ask for most, counted from the listings
/embed/v1/roadmap         ordered published courses of a learning path (path picker without ?path=)
/embed/v1/embed.js        optional resizer script (see below)
```

Query parameters (all optional, parsed and clamped, never echoed): `key` (public partner key, `pk_` + 12 lowercase letters or digits), `limit` (1-10, default 5), `theme` (`light`, `dark`, `auto`), `level` (`secondary`, `undergraduate`, `postgraduate`), `field` (`engineering`, `medicine`, `law`, `business`, `science`, `computing`, `arts`), `path` (a roadmap id), `resize=1`. A future incompatible change would be `/embed/v2/...`; `v1` URLs keep working.

The routes are route handlers (not pages) on purpose: the `(web)` layout's site chrome must not wrap an embed, and a handler gives exact control of every header. `GET` and `HEAD` are the only verbs exported (a test asserts it).

## What the widgets read

Only public data, through the same catalogues the public pages use: listings with `trust: "verified"`, no scam signals, deadline today or later (`src/data`), `content/courses` and `content/paths` for the roadmap, and counts derived from those listings. Order is nearest deadline then title: Plus status, sponsorship and payment never change what appears or in which order. Readiness counts use only requirements Providia has CONFIRMED; unconfirmed ones are never stated as fact. A roadmap lists only published courses and says how many of its courses are published. When nothing matches, the widget says so; there is no placeholder data. Links are same-site paths built from slugs (percent-encoded); a provider-supplied URL is never rendered as a link.

## Partner key: attribution and caps, nothing else

The key is PUBLIC (it sits in the URL). It is used for exactly two things: attributing loads (an anonymous `(key, widget, day) -> loads` counter) and applying that partner's own limits (requests per minute, a daily cap, and an optional allow-list of framing origins). It grants no read beyond what an anonymous visitor has and no write of any kind. The database door given to the embed code (`WIDGET_RPC`) can call two functions, `widget_key_lookup` and `widget_record_load`; a test asserts every other function is refused and that the embed modules import nothing write-capable.

* Unknown or malformed key: the widget serves anonymously; the key is not echoed anywhere.
* Suspended key: 403 notice page. Daily cap reached: 429 notice page, no data.
* A recognised key is added to outbound links as `utm_content=<key>` so click-throughs can be attributed; content and order are identical to the anonymous widget (tested).
* Keys are issued, listed and suspended by an admin: `/api/partners/admin/widgets`. The database generates them. Counts are origin loads; CDN cache hits are not counted, so they are a floor, not impressions.

## Security design

| Concern | Control |
| --- | --- |
| XSS from provider text | every non-literal string goes through `escapeHtml` (`& < > " ' `` ` ``) after control and bidi characters are removed; no markup is ever built from data; tests render hostile titles, providers, amounts and slugs |
| Script injection | CSP `default-src 'none'; style-src 'unsafe-inline'; script-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'; object-src 'none'`. No images, fonts, frames, forms or connections. The only exception is the resize handshake, allowed by SHA-256 hash of the exact inline script, and only when `resize=1` |
| Who may frame it | `frame-ancestors https:` by default (any https page, never http); with an allow-list, exactly those origins. Origins are validated (`https://host[:port]`, lowercase, no path, no wildcard) in TypeScript and in a table check, so a CSP directive cannot be smuggled in |
| Frame the rest of the site? | No. Only `/embed/**` may be framed; see `docs/integration/partners.md` for the `next.config.ts` change that keeps `X-Frame-Options: DENY` everywhere else |
| Cookies | none set by the widget. The edge proxy must also skip `/embed/**` (it adds a country cookie elsewhere); see the integration doc |
| Third parties | none: no scripts, fonts, images, trackers |
| Rate limiting | in-memory fixed window per network (60 per minute) and per key (the key's own limit); 429 with `Retry-After`. Serverless instances do not share memory, so this is a best-effort brake; cacheable responses and the Vercel firewall are the hard limit, and each key also has a database daily cap |
| Caching | `public, max-age=300, s-maxage=1200, stale-while-revalidate`; refusals are `no-store` |
| Other headers | `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy` denying camera, microphone, geolocation and payment, `X-Robots-Tag: noindex` |
| Write path | none. The handler's only side effect is the anonymous load counter. The widgets cannot mutate canonical truth |

## Resize protocol (optional, origins validated both ways)

The plain iframe has a fixed height and needs no script. With `resize=1`, `data-providia` on the iframe, and `<script async src="/embed/v1/embed.js">`:

1. `embed.js` (parent side, under 2 KB, served as static text) sends `{type:"providia:hello", v:1}` to the Providia origin only, to iframes marked `data-providia` whose `src` is on that origin.
2. The widget's inline script answers only a hello that comes from `window.parent`, from an `https` origin, and, when the key has an allow-list, from a listed origin. It replies `{type:"providia:resize", v:1, height}` to exactly that origin.
3. `embed.js` accepts a resize only when `event.origin` is the Providia origin, `event.source` is one of its own marked iframes, and the message has the exact shape; the height is clamped to 120-4000 px.

Neither side reads page content, storage or cookies, sends anything else, or makes a request. Tests run the real shipped scripts in a sandbox against forged origins, sources and shapes.

## Snippets

`GET /api/embed/v1/snippet?widget=<w>&key=<pk>&height=<n>&resize=1` returns the iframe (and optional script tag) as escaped strings. `/partners/widgets` shows live, sandboxed previews and the copy-paste code.

## What is NOT done

* The header and proxy changes in `docs/integration/partners.md` are not applied (shared files). Until they are, `X-Frame-Options: DENY` still applies to `/embed/**`, so the widgets will not display inside other sites, and the proxy may add a country cookie to embed responses.
* Not run in a browser or against a running server in this environment (the dev server could not start here: the shared `node_modules` symlink is rejected by Turbopack and the webpack fallback fails on an existing `node:crypto` import in `src/lib/errors.ts`, neither part of this workstream). The handlers, renderers, scripts and routes were exercised directly in unit tests.
* No per-widget analytics beyond the load counter, by design.
* The accessibility of the widget markup is by construction (landmark, heading, real links, focus ring, contrast in light and dark, no colour-only meaning); no assistive-technology test was run.
