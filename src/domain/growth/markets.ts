/** Country operating-room scoring from real counts. "unknown" is a market of its own and is never scored as a country. */
export interface MarketFacts {
  country: string;
  users: number;
  new7: number;
  prev7: number;
  activated: number;
  returned: number;
  plusClicks: number;
  payers: number;
  ambassadors: number;
  creators: number;
  organizations: number;
  leads: number;
}
export type Recommendation = "EXPAND" | "RECRUIT_AMBASSADORS" | "RECRUIT_CREATORS" | "BUILD_ORGANIZATION_PIPELINE" | "IMPROVE_ACTIVATION" | "INSUFFICIENT_DATA";

export interface MarketScore {
  country: string;
  score: number | null;
  activationRate: number | null;
  growth7: number | null;
  recommendations: Array<{ rec: Recommendation; because: string }>;
}

const MIN_USERS = 10;
const pct = (n: number, d: number) => (d > 0 ? n / d : null);

export function scoreMarket(m: MarketFacts): MarketScore {
  const activationRate = pct(m.activated, m.users);
  const growth7 = m.prev7 > 0 ? (m.new7 - m.prev7) / m.prev7 : m.new7 > 0 ? 1 : null;
  if (m.country === "unknown" || m.users < MIN_USERS) {
    return { country: m.country, score: null, activationRate, growth7, recommendations: [{ rec: "INSUFFICIENT_DATA", because: m.country === "unknown" ? "Country is not recorded for these users." : `Only ${m.users} users; at least ${MIN_USERS} are needed before a market is scored.` }] };
  }
  const retention = pct(m.returned, m.activated) ?? 0;
  const paid = pct(m.payers, m.users) ?? 0;
  const coverage = Math.min(1, (m.ambassadors + m.creators) / Math.max(1, Math.ceil(m.users / 50)));
  const score = Math.round(100 * (0.25 * Math.min(1, (growth7 ?? 0) + 0.5) * 0.5 + 0.25 * (activationRate ?? 0) + 0.2 * retention + 0.15 * Math.min(1, paid * 20) + 0.15 * coverage));
  const recs: MarketScore["recommendations"] = [];
  if ((activationRate ?? 0) < 0.3) recs.push({ rec: "IMPROVE_ACTIVATION", because: `Only ${Math.round((activationRate ?? 0) * 100)}% of ${m.users} users are activated.` });
  if (m.ambassadors === 0 && m.users >= 25) recs.push({ rec: "RECRUIT_AMBASSADORS", because: `${m.users} users and no ambassador.` });
  if (m.creators === 0 && (growth7 ?? 0) > 0.2) recs.push({ rec: "RECRUIT_CREATORS", because: "Registrations are accelerating with no creator partner." });
  if (m.organizations === 0 && m.leads === 0 && m.users >= 50) recs.push({ rec: "BUILD_ORGANIZATION_PIPELINE", because: "Material user base and no organization in the pipeline." });
  if ((activationRate ?? 0) >= 0.4 && (growth7 ?? 0) > 0) recs.push({ rec: "EXPAND", because: "Activation is healthy and registrations are growing." });
  return { country: m.country, score, activationRate, growth7, recommendations: recs.length ? recs : [{ rec: "INSUFFICIENT_DATA", because: "No rule fired on the current numbers." }] };
}
