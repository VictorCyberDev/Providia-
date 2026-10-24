#!/usr/bin/env node
/**
 * One-off report, not wired into the build: how many live listings would pass isProvidiaVerified
 * (src/lib/intel/verification.ts), the strict per-field provenance test, versus the 21-day recency label.
 *
 *   node scripts/count-strict-verified.mjs [path/to/opportunities.ts] [YYYY-MM-DD]
 *
 * Reads the generated catalogue (src/data/opportunities.ts by default) and mirrors the rule: not a warning, and
 * officialSource, deadline and eligibility must each be a confirmed check no older than FRESH_DAYS.
 */
import { readFileSync } from "node:fs";

const file = process.argv[2] || new URL("../src/data/opportunities.ts", import.meta.url).pathname;
const today = process.argv[3] || new Date().toISOString().slice(0, 10);

const config = readFileSync(new URL("../src/lib/intel/config.ts", import.meta.url), "utf8");
const FRESH_DAYS = Number(/FRESH_DAYS\s*=\s*(\d+)/.exec(config)?.[1]);
if (!Number.isFinite(FRESH_DAYS)) throw new Error("could not read FRESH_DAYS from src/lib/intel/config.ts");

const src = readFileSync(file, "utf8");
const list = JSON.parse(src.slice(src.indexOf("= [") + 2, src.lastIndexOf("];") + 1));

const DAY = 86_400_000;
const dayNo = (iso) => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY);
const fieldVerified = (c) => {
  if (!c || c.status !== "confirmed" || !c.checkedAt) return false;
  return dayNo(today) - dayNo(c.checkedAt) <= FRESH_DAYS;
};
const strict = (o) => o.trust !== "warning" && ["officialSource", "deadline", "eligibility"].every((f) => fieldVerified(o.verification?.[f]));

const live = list.filter((o) => o.trust !== "warning" && dayNo(o.deadline) >= dayNo(today));
const strictN = live.filter(strict).length;
const recentN = live.filter((o) => dayNo(today) - dayNo(o.lastVerified) <= 21).length;
const withVerification = live.filter((o) => o.verification).length;
const pct = (n) => (live.length ? ((100 * n) / live.length).toFixed(1) : "0.0");
console.log(JSON.stringify({ file, today, FRESH_DAYS, openListings: live.length, withVerificationRecord: withVerification, strictVerified: strictN, strictVerifiedPct: `${pct(strictN)}%`, checkedWithin21Days: recentN, checkedWithin21DaysPct: `${pct(recentN)}%` }, null, 2));
