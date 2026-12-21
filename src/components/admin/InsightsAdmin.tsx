"use client";
import { useState } from "react";
import { Lightbulb, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { toast } from "@/components/ui/Toast";
import { countryName } from "@/data";
import { useAdmin } from "@/lib/adminApi";
import { authHeader } from "@/lib/supabase/client";
import { FEATURE_NAMES, type Advice, type Insights } from "@/lib/insights";
import { BarList, Panel } from "./Panel";

const fmtMs = (ms: number | null | undefined) => {
  if (!ms) return "–";
  const s = Math.round(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
};
const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : "–");
const DEVICE: Record<string, string> = { mobile: "Phone", tablet: "Tablet", desktop: "Computer" };

function Stat({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="rounded-lg bg-surface p-4 shadow-1">
      <p className="text-[13px] text-ink-3">{label}</p>
      <p className="tabular mt-1 text-[26px] font-[720] tracking-[-0.02em] text-ink">{value}</p>
      {sub && <p className="mt-0.5 text-[12px] leading-4 text-ink-3">{sub}</p>}
    </div>
  );
}

/** Admin › Insights: who visits, from where, for how long, what they use, and what to do about it. */
export function InsightsAdmin() {
  const [days, setDays] = useState<"7" | "30" | "90">("30");
  const { data, state } = useAdmin<Insights>(`/api/admin/insights?days=${days}`);
  const [advice, setAdvice] = useState<Advice[] | null>(null);
  const [asking, setAsking] = useState(false);
  const r = data?.report;
  const f = data?.funnel;

  const ask = async () => {
    setAsking(true);
    const res = await fetch("/api/admin/insights", { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ days: Number(days) }) }).catch(() => null);
    setAsking(false);
    const b = (await res?.json().catch(() => null)) as { advice?: Advice[] } | null;
    if (!res?.ok || !b?.advice?.length) return toast("The AI adviser is busy. Try again in a minute.", { tone: "error" });
    setAdvice(b.advice);
  };

  const maxDaily = Math.max(1, ...(r?.daily.map((d) => d.visitors) ?? [1]));
  const measurementLabel = f?.measurementStart ? new Date(f.measurementStart).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : null;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-[720] leading-[34px] tracking-[-0.03em] text-ink">Insights</h1>
          <p className="mt-1 text-[15px] text-ink-3">Privacy-light first-party analytics. Traffic uses daily rotating visitor hashes; conversion uses session-only identifiers that do not persist across browser sessions.</p>
        </div>
        <Segmented
          label="Period"
          value={days}
          onChange={(v) => {
            setDays(v as typeof days);
            setAdvice(null);
          }}
          options={[
            { value: "7", label: "7 days" },
            { value: "30", label: "30 days" },
            { value: "90", label: "90 days" },
          ]}
        />
      </header>

      {state === "offline" && <p className="rounded-md bg-surface-2 px-4 py-3 text-[14px] text-ink-3">Insights appear when the site is connected to Supabase.</p>}
      {state === "error" && <p className="rounded-md bg-warning-soft px-4 py-3 text-[14px] text-warning">Couldn’t load insights. Refresh to try again.</p>}

      {r && f && (
        <>
          <section aria-label="Traffic" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat label="Visitor-days" value={r.visitors} sub="Unique within each day, then added up" />
            <Stat label="Page views" value={r.views} sub={r.visitors ? `${(r.views / r.visitors).toFixed(1)} per daily visit` : undefined} />
            <Stat label="Average daily visit" value={fmtMs(r.avgVisitMs)} sub="Visible time grouped by daily visitor" />
            <Stat label="One-page daily visits" value={`${r.bounceRate}%`} sub="One page in that visitor-day" />
            <Stat label="Signed-in daily visits" value={`${r.signedInShare}%`} />
            <Stat label="From the installed app" value={`${r.installedShare}%`} />
          </section>

          <Panel id="daily" title="Visitors per day" meta={r.daily.length ? "Each day is independently deduplicated; people are not tracked across days." : "No visits recorded in this period yet."}>
            {r.daily.length > 0 && (
              <div className="flex h-40 items-end gap-1" role="img" aria-label={`Daily visitors, highest ${maxDaily}`}>
                {r.daily.map((d) => (
                  <div key={d.d} className="group relative flex h-full min-w-0 flex-1 flex-col justify-end">
                    <div className="rounded-t-[3px] bg-[var(--pv-chart-1)]" style={{ height: `${Math.max(2, (d.visitors / maxDaily) * 100)}%` }} title={`${d.d}: ${d.visitors} daily visitors, ${d.views} views${d.sessions !== undefined ? `, ${d.sessions} sessions` : ""}`} />
                  </div>
                ))}
              </div>
            )}
            {r.daily.length > 0 && (
              <p className="flex justify-between text-[12px] text-ink-3">
                <span>{r.daily[0]!.d}</span>
                <span>{r.daily[r.daily.length - 1]!.d}</span>
              </p>
            )}
          </Panel>

          <Panel id="funnel" title="Sign-up and activation funnel" meta={f.sessions > 0 ? `Measured sessions and accounts created over the same window${measurementLabel ? `, from ${measurementLabel}` : ""}.` : "Session conversion measurement begins with the M1 analytics contract. Account activation remains available below."}>
            <BarList
              label="Funnel"
              max={Math.max(1, f.sessions, f.signups)}
              rows={[
                ...(f.sessions > 0 ? [{ label: "Measured sessions", value: f.sessions }, { label: `Signed up (${pct(f.signups, f.sessions)})`, value: f.signups }] : [{ label: "Signed up", value: f.signups }]),
                { label: `Finished setup (${pct(f.onboarded, f.signups)})`, value: f.onboarded },
                { label: `Saved a scholarship (${pct(f.saved, f.signups)})`, value: f.saved },
                { label: `Started an application (${pct(f.applied, f.signups)})`, value: f.applied },
              ]}
            />
            {r.sessionCoveragePct !== undefined && <p className="mt-3 text-[12px] text-ink-3">Session-id coverage in this report: {r.sessionCoveragePct}%. Historical pre-M1 rows are intentionally excluded from session conversion.</p>}
          </Panel>

          <Panel id="seo-funnel" title="Organic search to Plus funnel" meta="First-touch cohorts by acquisition source and landing page. Signup-user save/check counts cover the first and signup sessions; later sessions are not tied to a user profile in this privacy-light event stream.">
            {data.seoFunnel.length === 0 ? (
              <p className="text-[14px] text-ink-3">No SEO acquisition cohorts are recorded in this period yet. New events will appear here after visitors land, view opportunities and interact with the public pages.</p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                  <Stat label="Organic landings" value={data.seoFunnel.reduce((n, row) => n + row.organic_landing_sessions, 0)} />
                  <Stat label="Opportunity views" value={data.seoFunnel.reduce((n, row) => n + row.opportunity_view_sessions, 0)} />
                  <Stat label="Save intents" value={data.seoFunnel.reduce((n, row) => n + row.save_intent_sessions, 0)} />
                  <Stat label="Eligibility checks" value={data.seoFunnel.reduce((n, row) => n + row.eligibility_check_sessions, 0)} />
                  <Stat label="Attributed signups" value={data.seoFunnel.reduce((n, row) => n + row.attributed_signups, 0)} />
                  <Stat label="Paid Plus users" value={data.seoFunnel.reduce((n, row) => n + row.attributed_paid_users, 0)} />
                </div>
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[1180px] border-collapse text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-line text-ink-3">
                        <th className="px-2 py-2 font-semibold">Source / landing page</th>
                        <th className="px-2 py-2 text-right font-semibold">Organic</th>
                        <th className="px-2 py-2 text-right font-semibold">Views</th>
                        <th className="px-2 py-2 text-right font-semibold">Saves</th>
                        <th className="px-2 py-2 text-right font-semibold">Eligibility</th>
                        <th className="px-2 py-2 text-right font-semibold">Signup users saved</th>
                        <th className="px-2 py-2 text-right font-semibold">Signup users checked</th>
                        <th className="px-2 py-2 text-right font-semibold">Signups</th>
                        <th className="px-2 py-2 text-right font-semibold">Paid Plus</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.seoFunnel.slice(0, 25).map((row) => (
                        <tr key={row.source + row.landing_page} className="border-b border-line/70">
                          <td className="max-w-[420px] px-2 py-2">
                            <p className="font-semibold text-ink">{row.source === "organic_search" ? "Organic search" : row.source}</p>
                            <p className="truncate text-ink-3">{row.landing_page}</p>
                          </td>
                          <td className="tabular px-2 py-2 text-right text-ink">{row.organic_landing_sessions}</td>
                          <td className="tabular px-2 py-2 text-right text-ink">{row.opportunity_view_sessions}</td>
                          <td className="tabular px-2 py-2 text-right text-ink">{row.save_intent_sessions}</td>
                          <td className="tabular px-2 py-2 text-right text-ink">{row.eligibility_check_sessions}</td>
                          <td className="tabular px-2 py-2 text-right text-ink">{row.attributed_users_with_save_action}</td>
                          <td className="tabular px-2 py-2 text-right text-ink">{row.attributed_users_with_eligibility_check}</td>
                          <td className="tabular px-2 py-2 text-right font-semibold text-ink">{row.attributed_signups}</td>
                          <td className="tabular px-2 py-2 text-right font-semibold text-ink">{row.attributed_paid_users}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Panel>

          <div className="grid gap-6 xl:grid-cols-2">
            <Panel id="features" title="Features used" meta="Each time someone uses a feature, with privacy-preserving daily visitor counts.">
              {r.events.length === 0 ? (
                <p className="text-[14px] text-ink-3">No feature use recorded yet.</p>
              ) : (
                <BarList label="Features" rows={r.events.map((e) => ({ label: `${FEATURE_NAMES[e.label] ?? e.label} · ${e.visitors ?? 0} daily visitors`, value: e.n }))} />
              )}
            </Panel>
            <Panel id="pages" title="Top pages" meta="Views and average visible time on the page.">
              {r.pages.length === 0 ? (
                <p className="text-[14px] text-ink-3">No pages viewed yet.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-line">
                  {r.pages.map((p) => (
                    <li key={p.path} className="flex items-center gap-3 py-2 text-[14px]">
                      <span className="min-w-0 flex-1 truncate text-ink">{p.path}</span>
                      <span className="tabular w-14 text-right font-semibold text-ink">{p.views}</span>
                      <span className="tabular w-16 text-right text-ink-3">{fmtMs(p.avg_ms)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel id="sources" title="Where visitors come from" meta="The site that linked to Providia. “Direct / app” is typed, bookmarked, WhatsApp or the installed app.">
              {r.referrers.length ? <BarList label="Sources" rows={r.referrers.map((x) => ({ label: x.label, value: x.n }))} /> : <p className="text-[14px] text-ink-3">–</p>}
            </Panel>
            <Panel id="campaigns" title="Campaigns" meta="From links with ?utm_source=…&utm_campaign=… (or ?ref=…). Use these on every post and ad.">
              {r.campaigns.length ? (
                <BarList label="Campaigns" rows={r.campaigns.map((x) => ({ label: x.label, value: x.n }))} />
              ) : (
                <p className="text-[14px] text-ink-3">
                  No tagged links yet. Example: <span className="font-mono text-ink-2">providia.app/?utm_source=whatsapp&utm_campaign=oct-launch</span>
                </p>
              )}
            </Panel>
            <Panel id="countries" title="Countries">
              {r.countries.length ? <BarList label="Countries" rows={r.countries.map((x) => ({ label: x.label === "??" ? "Unknown" : countryName(x.label), value: x.n }))} /> : <p className="text-[14px] text-ink-3">–</p>}
            </Panel>
            <Panel id="devices" title="Devices and browsers">
              {r.devices.length ? <BarList label="Devices" rows={r.devices.map((x) => ({ label: DEVICE[x.label] ?? x.label, value: x.n }))} /> : <p className="text-[14px] text-ink-3">–</p>}
              {r.browsers.length > 0 && <p className="text-[13px] text-ink-3">{r.browsers.map((b) => `${b.label} ${b.n}`).join(" · ")}</p>}
            </Panel>
          </div>

          <Panel id="hours" title="When people visit" meta="Page views by hour, Lagos time. Post and start ads just before the peak.">
            <div className="flex h-24 items-end gap-0.5" role="img" aria-label="Views by hour of day">
              {Array.from({ length: 24 }, (_, h) => {
                const n = r.hours.find((x) => x.h === h)?.n ?? 0;
                const max = Math.max(1, ...r.hours.map((x) => x.n));
                return <div key={h} className="flex-1 rounded-t-[2px] bg-[var(--pv-chart-1)]" style={{ height: `${Math.max(2, (n / max) * 100)}%` }} title={`${h}:00 · ${n} views`} />;
              })}
            </div>
            <p className="flex justify-between text-[12px] text-ink-3">
              <span>00:00</span>
              <span>12:00</span>
              <span>23:00</span>
            </p>
          </Panel>

          <Panel
            id="advice"
            title="What to do next"
            meta="Quick rules from your numbers. For a fuller plan (channels, ads, budget, product), ask the AI adviser."
            action={
              <Button size="sm" icon={<Sparkles />} loading={asking} onClick={() => void ask()}>
                {advice ? "Ask again" : "Get an AI marketing plan"}
              </Button>
            }
          >
            <ul className="flex flex-col gap-3">
              {data.tips.map((t) => (
                <li key={t.title} className="flex gap-3">
                  <Lightbulb aria-hidden className="mt-0.5 size-[18px] shrink-0 text-ink-3" strokeWidth={1.8} />
                  <div>
                    <p className="text-[15px] font-semibold text-ink">{t.title}</p>
                    <p className="text-[14px] leading-5 text-ink-2">{t.body}</p>
                  </div>
                </li>
              ))}
            </ul>
            {advice && (
              <ol className="mt-2 flex flex-col gap-3 border-t border-line pt-4" data-testid="ai-advice">
                {advice.map((a, i) => (
                  <li key={a.title} className="rounded-md bg-surface-2 p-3.5">
                    <p className="text-[15px] font-semibold text-ink">
                      {i + 1}. {a.title}
                    </p>
                    {a.why && <p className="mt-1 text-[13px] leading-5 text-ink-3">{a.why}</p>}
                    <p className="mt-1.5 text-[14px] leading-5 text-ink-2">
                      <b>Do this:</b> {a.action}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
