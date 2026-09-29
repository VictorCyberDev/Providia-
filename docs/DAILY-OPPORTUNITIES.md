# Daily opportunities run

> **Automatic collector (runs without Claude).** `src/lib/collector/` reads the opportunity-site feeds in
> `sources.ts`, confirms each lead on its official page with Groq (gpt-oss-20b, then Qwen), and saves
> listings to Supabase `collected_opportunities`. Supabase pg_cron calls `/api/cron/discover` (every 6 h),
> `/api/cron/process` (every 20 min) and `/api/cron/daily` (05:30 WAT: expire + rebuild via DEPLOY_HOOK_URL).
> Every build merges collected rows (`scripts/build-opportunities.mjs`); hand-checked files win on conflicts.
> Review rejects: `select title, reason from collected_posts where status <> 'queued' order by processed_at desc`.
> To remove a bad listing: `update collected_opportunities set status = 'rejected' where slug = '…'`.
> The Claude run below is optional extra curation on top of the collector.

A scheduled Claude session runs this every morning (about 04:45 WAT). It keeps Providia's listings
current: adds new opportunities, updates changed ones, and removes closed ones. It uses ordinary web
search and page fetching (WebSearch / WebFetch). It must not use Firecrawl or Apollo.

## Where things live

- `content/opportunities/<slug>.json` — one record per opportunity (schema below).
- `scripts/build-opportunities.mjs` — validates records and generates `src/data/opportunities.ts`.
- Production deploys from the `claude/modest-pascal-y5o1bu` branch when a commit message contains `[deploy]`.

## Steps

1. `git fetch origin claude/modest-pascal-y5o1bu && git checkout claude/modest-pascal-y5o1bu && git pull`, then `npm ci`.
2. **Expire:** for every record whose `deadline` is before today, set `"status": "expired"` (keep the file).
3. **Re-check:** re-open the `officialUrl` of up to 15 live records with the oldest `lastVerified`. If details
   changed (deadline, amount, eligibility, documents), update the record, set `updatedAt` and `lastVerified` to
   today. If the page now says closed, or it's gone, set `"status": "expired"`. If unchanged, just set `lastVerified`.
4. **Discover widely.** Scope: scholarships, fellowships, grants, funded exchanges and leadership programmes,
   internships and graduate schemes, competitions with prizes, funded conferences and free training with a dated
   intake, all open to Nigerians. Check where opportunities get posted:
   - LinkedIn via web search (`site:linkedin.com scholarship 2027 Nigerian`, `site:linkedin.com "fully funded" apply`),
     including posts by opportunity pages such as iCanStudent;
   - opportunity sites' latest posts: opportunitiesforafricans.com, opportunitydesk.org, afterschoolafrica.com,
     scholars4dev.com, myschoolgist.com, scholarsworld.ng, youthopportunities.org, opportunitiescorners.com,
     worldscholarshipforum.com, scholarshipair.com, scholarshipset.com, fundsforngos.org, icanstudent;
   - plain keyword searches (rotate: "scholarship 2027 Nigerian students", "fully funded masters 2027 Africa",
     "undergraduate scholarship Nigeria 2026", "graduate trainee 2026 Nigeria", "essay competition 2026 Nigeria").
   Aim for 10–20 good new records a day. Put the post where you found it as the second source.
5. For each candidate: **confirm on the official source with WebFetch** (the provider's own site). Aggregators
   and LinkedIn posts may be used only to discover. Skip it if the current-cycle deadline isn't on the official page, if it charges
   applicants a fee, or if anything looks like a scam (asks for payment or bank details, guarantees success).
6. Write the record in your own words (never copy sentences). New records get `addedAt` = today and
   `lastVerified` = today. Don't duplicate an existing slug or the same programme under a new slug.
7. `node scripts/build-opportunities.mjs --strict`, then `npx tsc --noEmit -p .` and `npx eslint . --quiet`.
   Fix any problem it lists.
8. Commit only `content/opportunities/` and `src/data/opportunities.ts` with a message like
   `Opportunities: +4 new, 3 updated, 2 expired [deploy]` (list the titles in the body), and push.
9. Finish with a short summary: added, updated, expired, skipped (and why).

## Watch list (check these first; they usually open soon)

Nigerian schemes whose next cycle isn't announced yet (as of 26 Sep 2026): NLNG undergraduate and
postgraduate scholarships (usually opens mid-November), Agbami (last closed mid-January), Aliko Dangote
Foundation STEM scheme (announced for October 2026), TotalEnergies scholarship scheme, Jim Ovia Foundation,
Federal Government Bilateral Education Agreement (BEA, usually November–January), MEXT (Japan), Chinese
Government Scholarship, Türkiye Burslari (January–February), Swedish Institute, GREAT Scholarships 2027–28,
Commonwealth Shared Scholarships (mid-December), Mandela Rhodes (March 2027), Tony Elumelu Foundation (early 2027).
Strong candidates that couldn't be confirmed yet (official page didn't load): Reach Oxford scholarship,
University of Melbourne International Undergraduate Scholarship, NITDA National AI Innovation Challenge
(Nigeria, ~12 Oct 2026), Rise (Schmidt Futures), Clarendon and Weidenfeld-Hoffmann (Oxford), Cambridge Trust,
Global Korea Scholarship (Nigeria eligibility), Hult Prize and Microsoft Imagine Cup (deadlines not yet published).
Recheck UBA Foundation National Essay Competition: its page said "Application Closed" next to an
October 23 deadline, so it was left out until that's clear.

## Record schema (`content/opportunities/<slug>.json`)

```json
{
  "slug": "chevening-scholarships-2027",
  "status": "live",
  "title": "Chevening Scholarships 2027/28",
  "shortTitle": "Chevening Scholarships",
  "summary": "≤ 180 characters, own words",
  "provider": "UK Foreign, Commonwealth & Development Office",
  "hostCountry": "GB",
  "levels": ["postgraduate"],
  "fields": ["any"],
  "funding": "full",
  "amountText": "Tuition, living allowance, flights and visa",
  "opens": "2026-08-05",
  "deadline": "2026-10-06",
  "deadlineNote": "11:00 UTC",
  "eligibleCountries": "any",
  "eligibilityNote": "≤ 120 characters",
  "minCgpa": null,
  "requirements": [{ "doc": "transcript", "label": "Degree transcript", "status": "confirmed" }],
  "statementPrompt": null,
  "officialUrl": "https://www.chevening.org/scholarship/nigeria/",
  "sources": ["https://www.chevening.org/scholarship/nigeria/", "https://www.chevening.org/eligibility/"],
  "addedAt": "2026-09-26",
  "updatedAt": "2026-09-26",
  "lastVerified": "2026-09-26",
  "article": {
    "dek": "…", "whoFor": ["…"], "whatYouGet": "…", "howToApply": ["…"],
    "tips": "…", "commonMistake": "…", "typicalTimeline": ""
  },
  "notes": "anything uncertain"
}
```

Allowed values: `levels` secondary · undergraduate · postgraduate; `fields` engineering · medicine · law ·
business · science · computing · arts · any; `funding` full · partial · stipend · travel; requirement `doc`
waec · jamb · cgpa-slip · transcript · student-id · passport · english-test · cv · recommendation · statement ·
proof-of-funds · admission-letter · research-proposal · state-of-origin; requirement `status` confirmed · verify
(verify = couldn't confirm on the official page; the app says "check the official page").
