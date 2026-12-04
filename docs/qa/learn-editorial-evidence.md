# Editorial evidence gate for new and major public course editions

This is a pre-release check, not a publication, ranking, or factual-verification service. It does not read deployed data, modify content, or participate in runtime catalogue, lesson URL, sitemap, canonical, robots, or indexing decisions. Existing or same-major editions and drafts are not required to have this new sidecar. Their existing curriculum checks still apply. Major versions should represent substantial revisions; an editor must not evade the added review by misclassifying a substantial rewrite as a patch. Codify any finer revision classification separately before enabling a required check.

An editor runs:
```sh
node scripts/qa/learn-editorial-evidence.mjs <full-trusted-base-commit-SHA>
node --test tests/unit/learn-editorial-evidence.test.mjs
```

Use the immutable base SHA supplied by the review context. The gate reads committed content from base and HEAD only, not working-tree manuscripts. A new public course or increase in the major edition requires `content/courses/_editorial/<slug>.quality.json`; nested _editorial files are never course files. A passing programme gate does not put a short course into the separate approval allowlist. Existing indexable courses are not bulk refreshed or deindexed.

Manifest format: `schemaVersion: 1`, exact `slug`, `version`, exact file-byte `contentSha256`, `review` (`author`, distinct `reviewer`, `reviewedOn` UTC YYYY-MM-DD, `decision: "approve"`, substantive `notes`), and exactly one item per published lesson. Each lesson record specifies `moduleId`, `lessonId`, one exact authored distinct `outcome`, `practice.deliverable` quoted from its exercise prompt and `practice.successCheck` quoted from its self-check, and relevant `claims` with exact authored `excerpt`, official primary-source HTTPS `url`, and precise `locator` (section name/page/version). Keep distinct learner outputs rather than rephrased promises. Inspect all material factual claims, original applied practice and expected learner output manually; the checker verifies evidence shape and linkage, not source authority, source availability, originality or whether a reviewer really approved. School benchmark, schema and release checks remain required. The test file uses clearly synthetic approvals; do not copy those into a real record.

The current proposal deliberately does not activate a required CI policy for all branches. If approved, pass the trusted pull request base SHA to the CLI after ensuring a full-history checkout. Never replace the published catalogue with placeholders or interpret a clean zero-edition result as an editorial audit of the legacy collection.
