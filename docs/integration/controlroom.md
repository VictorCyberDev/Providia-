# Integration changes for the Control Room expansion

## 1. Ship course files with the Control Room bundle (`next.config.ts`)

The learning section reads `content/courses/*.json` and `content/courses/_matrix/*.json` at runtime (`course-quality-server.ts`, `readFileSync`). Add to `outputFileTracingIncludes`:

```ts
"/admin/control-room": ["./content/courses/*.json", "./content/courses/_matrix/*.json"],
"/api/admin/control-room/sections": ["./content/courses/*.json", "./content/courses/_matrix/*.json"],
"/api/admin/control-room/sections/[section]": ["./content/courses/*.json", "./content/courses/_matrix/*.json"],
```

## 2. Migrations

Apply `0100`-`0104` after all earlier ranges (they feature-detect missing tables, so order against other workstreams is safe, but run the rehearsal script once on the merged tree).

## 3. No other shared files change. No new env vars. No package.json change.
