/** Morning brief. Compiled only from numbers passed in; zeros are reported as zeros, and nothing is invented. */
export interface BriefInput {
  asOf: string;
  growth: { signups24h: number; signups7d: number; signupsPrev7d: number; activated7d: number; returning7d: number; referralSignups7d: number };
  revenue: { verifiedPayments7d: number; revenueMinor7d: Record<string, number>; refunds7d: number; realActivePayers: number; sponsoredSeatsActive: number };
  actions: { open: number; high: number; draftsAwaiting: number; failedJobs24h: number };
  markets: Array<{ country: string; users: number; new7: number; prev7: number }>;
  surfaces: Array<{ surface: string; impressions: number; clicks: number; paid: number }>;
}
export interface Brief {
  asOf: string;
  growth: string[];
  revenue: string[];
  actionRequired: Array<{ text: string; href: string }>;
  markets: string[];
  recommendations: Array<{ text: string; href: string }>;
}

const money = (m: Record<string, number>) => (Object.keys(m).length ? Object.entries(m).map(([c, v]) => `${c} ${(v / 100).toLocaleString("en-GB")}`).join(", ") : "none");

export function compileBrief(i: BriefInput): Brief {
  const g = i.growth;
  const growthLine = g.signupsPrev7d > 0 ? `${Math.round(((g.signups7d - g.signupsPrev7d) / g.signupsPrev7d) * 100)}% versus the previous 7 days` : "no previous-week baseline";
  const growth = [`${g.signups24h} new registrations in 24 hours; ${g.signups7d} in 7 days (${growthLine}).`, `${g.activated7d} activated and ${g.returning7d} returning users in 7 days.`, `${g.referralSignups7d} signups came through referrals in 7 days.`];
  const revenue = [`${i.revenue.verifiedPayments7d} verified payments in 7 days (${money(i.revenue.revenueMinor7d)}); ${i.revenue.refunds7d} refunds.`, `${i.revenue.realActivePayers} real active payers; ${i.revenue.sponsoredSeatsActive} sponsored seats active.`];
  const actionRequired: Brief["actionRequired"] = [];
  if (i.actions.draftsAwaiting) actionRequired.push({ text: `${i.actions.draftsAwaiting} outreach draft${i.actions.draftsAwaiting === 1 ? "" : "s"} awaiting your approval.`, href: "/admin/growth/prospects?stage=ready_for_review" });
  if (i.actions.high) actionRequired.push({ text: `${i.actions.high} high-priority action${i.actions.high === 1 ? "" : "s"} open.`, href: "/admin/actions" });
  if (i.actions.failedJobs24h) actionRequired.push({ text: `${i.actions.failedJobs24h} job run${i.actions.failedJobs24h === 1 ? "" : "s"} failed in 24 hours.`, href: "/admin/operations/jobs?status=failed" });
  const markets = i.markets.filter((m) => m.country !== "unknown").sort((a, b) => b.new7 - a.new7).slice(0, 3).map((m) => `${m.country}: ${m.new7} new in 7 days (${m.prev7} before), ${m.users} total.`);
  if (!markets.length) markets.push("No country is recorded for enough users to rank markets yet.");
  const recommendations: Brief["recommendations"] = [];
  const best = [...i.surfaces].filter((s) => s.impressions >= 20).sort((a, b) => b.paid / b.impressions - a.paid / a.impressions)[0];
  if (best && best.paid > 0) recommendations.push({ text: `The "${best.surface}" Plus surface leads: ${best.paid} paid from ${best.impressions} impressions.`, href: "/admin/revenue/plus" });
  const rising = i.markets.find((m) => m.country !== "unknown" && m.new7 >= 10 && m.new7 > m.prev7 * 1.5);
  if (rising) recommendations.push({ text: `${rising.country} registrations are accelerating (${rising.new7} vs ${rising.prev7}). Check ambassador and creator coverage.`, href: `/admin/growth/markets/${rising.country}` });
  if (!recommendations.length) recommendations.push({ text: "No evidence-backed recommendation today; the numbers are too small or flat.", href: "/admin" });
  return { asOf: i.asOf, growth, revenue, actionRequired, markets, recommendations };
}
