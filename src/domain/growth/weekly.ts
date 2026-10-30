/** Weekly commercial review: this week against last week, every line from internal numbers. Pure. */
export interface WeeklyInput {
  asOf: string;
  signups: { week: number; prev: number };
  activated: { week: number; prev: number };
  returning: { week: number; prev: number };
  payments: { week: number; prev: number; revenueMinorWeek: Record<string, number> };
  refunds: { week: number };
  currencies: Array<{ currency: string; priceViews: number; clicks: number; checkouts: number; paid: number }>;
  surfaces: Array<{ surface: string; impressions: number; clicks: number; paid: number }>;
  markets: Array<{ country: string; new7: number; prev7: number }>;
  jobs: { failed7d: number; lastGrowthRunAt: string | null };
  prospects: { readyForReview: number; sent: number; replied: number };
}
export interface WeeklyReview { asOf: string; sections: Array<{ title: string; lines: string[] }>; decisions: Array<{ verdict: "SCALE" | "FIX" | "PAUSE" | "KILL" | "WATCH"; text: string }> }

const delta = (a: number, b: number) => (b > 0 ? `${a} (${a >= b ? "+" : ""}${Math.round(((a - b) / b) * 100)}% vs ${b})` : `${a} (no prior week to compare)`);
const rate = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 100)}%` : "n/a");

export function compileWeekly(i: WeeklyInput): WeeklyReview {
  const money = Object.keys(i.payments.revenueMinorWeek).length ? Object.entries(i.payments.revenueMinorWeek).map(([c, v]) => `${c} ${(v / 100).toLocaleString("en-GB")}`).join(", ") : "none";
  const sections: WeeklyReview["sections"] = [
    { title: "Acquisition", lines: [`Signups: ${delta(i.signups.week, i.signups.prev)}.`, ...i.markets.filter((m) => m.country !== "unknown").sort((a, b) => b.new7 - a.new7).slice(0, 3).map((m) => `${m.country}: ${m.new7} new (${m.prev7} before).`)] },
    { title: "Activation", lines: [`Activated: ${delta(i.activated.week, i.activated.prev)}; ${rate(i.activated.week, i.signups.week)} of this week's signups.`] },
    { title: "Retention", lines: [`Returning users: ${delta(i.returning.week, i.returning.prev)}.`] },
    { title: "Monetization", lines: [`Verified payments: ${delta(i.payments.week, i.payments.prev)}; revenue ${money}; refunds ${i.refunds.week}.`] },
    { title: "Pricing and currencies", lines: i.currencies.length ? i.currencies.map((c) => `${c.currency}: ${c.priceViews} price views → ${c.clicks} Plus clicks → ${c.checkouts} checkouts → ${c.paid} paid.`) : ["No price events recorded yet."] },
    { title: "Plus surfaces", lines: i.surfaces.length ? i.surfaces.map((s) => `${s.surface}: ${s.impressions} impressions, ${s.clicks} clicks, ${s.paid} paid.`) : ["No upgrade prompts shown yet."] },
    { title: "Partnerships", lines: [`${i.prospects.readyForReview} prospects awaiting your review; ${i.prospects.sent} contacted; ${i.prospects.replied} replied.`] },
    { title: "Operations", lines: [`${i.jobs.failed7d} failed job runs in 7 days; last growth run ${i.jobs.lastGrowthRunAt ?? "never"}.`] },
  ];
  const decisions: WeeklyReview["decisions"] = [];
  for (const s of i.surfaces) {
    if (s.impressions >= 50 && s.paid > 0) decisions.push({ verdict: "SCALE", text: `"${s.surface}" turned ${s.impressions} impressions into ${s.paid} payments.` });
    else if (s.impressions >= 100 && s.clicks === 0) decisions.push({ verdict: "KILL", text: `"${s.surface}" had ${s.impressions} impressions and no clicks.` });
    else if (s.clicks >= 10 && s.paid === 0) decisions.push({ verdict: "FIX", text: `"${s.surface}" gets clicks (${s.clicks}) but no payments: check the price and checkout step.` });
  }
  if (i.signups.week > 0 && i.activated.week / i.signups.week < 0.25) decisions.push({ verdict: "FIX", text: `Only ${rate(i.activated.week, i.signups.week)} of new signups activate: the first session is the biggest leak.` });
  if (i.jobs.failed7d > 0) decisions.push({ verdict: "FIX", text: `${i.jobs.failed7d} job runs failed: open Operations › Jobs.` });
  if (!i.jobs.lastGrowthRunAt) decisions.push({ verdict: "PAUSE", text: "The growth worker has never run. Nothing to judge about partnerships yet." });
  if (!decisions.length) decisions.push({ verdict: "WATCH", text: "No evidence-backed decision this week: the numbers are too small or unchanged." });
  return { asOf: i.asOf, sections, decisions };
}
