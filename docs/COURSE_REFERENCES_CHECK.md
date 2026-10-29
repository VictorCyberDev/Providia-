# Course reference link check (2026-10-26)

Every reference URL cited in the 127 authored courses was requested once from the build sandbox (389 unique URLs, GET with redirects, 20 s timeout).

| Result | URLs |
| --- | --- |
| 200 or 202 (reachable) | 366 |
| 403 (bot-blocked: github.com, doi.org, iso.org, ec.europa.eu, hhs.gov, publicationethics.org; all real sites) | 17 |
| Not reachable from this network (timeouts, and ftc.gov which answers 404 even for its home page here) | 6 |
| Confirmed dead | 0 |

The six unreachable URLs, which should be re-checked from an unrestricted network before publication:

- https://nlp.stanford.edu/IR-book/
- https://www.ftc.gov/business-guidance/advertising-marketing
- https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business
- https://www.ftc.gov/business-guidance
- https://fairmlbook.org/
- https://www.gnu.org/software/bash/manual/

The 403 URLs are major organisations' documentation and standards pages that refuse automated requests; they were not edited. No URL was changed or removed on the strength of a sandbox-only failure.


## Second check: the 73 courses added on 2026-10-29 (2026-10-29)

275 unique URLs from the 73 new courses, requested once from the build sandbox (GET with redirects, 20 s timeout).

| Result | URLs |
| --- | --- |
| 2xx (reachable) | 240 |
| 401/403/429 (bot-blocked; all well-known sites) | 26 |
| 404 from this network: every one is on ftc.gov, which answers 404 even for its home page here | 6 |
| Not reachable from this network | 2 (https://www.chevening.org/, https://web.archive.org/) |
| 5xx | 1 (https://educationusa.state.gov/) |
| Confirmed dead | 0 |

The ftc.gov, web.archive.org, chevening.org and educationusa.state.gov URLs should be re-checked from an unrestricted network before the courses are promoted.
