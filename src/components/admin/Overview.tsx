"use client";
import Link from "next/link";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CheckCircle2, Lightbulb, SlidersHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useHydrated, useStore, type EmailQuotaState, type State } from "@/lib/store";
import { cn } from "@/lib/cn";
import { AdminHeader } from "./AdminHeader";
import { BarList, Panel } from "./Panel";
import { SignupsChart } from "./SignupsChart";
import { COUNTRIES, DATA_QUALITY, EMAIL_STATS, FUNNEL, INSIGHTS, KPIS, LEVELS, overviewCsv, quotaView } from "./data";

const selQuota = (s: State) => s.admin.emailQuota;

const QUOTA_LABEL: Record<EmailQuotaState, string> = { ok: "Normal", slow: "Slow delivery", capped: "Daily cap reached", queued: "Queued" };

function QuotaRing({ pct }: { pct: number }) {
  const size = 120;
  const stroke = 12;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const high = pct >= 90;
  const tick = (p: number) => {
    const a = (p / 100) * 2 * Math.PI - Math.PI / 2;
    const r1 = r - stroke / 2 - 3;
    const r2 = r + stroke / 2 + 3;
    return { x1: size / 2 + r1 * Math.cos(a), y1: size / 2 + r1 * Math.sin(a), x2: size / 2 + r2 * Math.cos(a), y2: size / 2 + r2 * Math.sin(a) };
  };
  return (
    <div className="relative size-[120px] shrink-0">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Email quota used today: ${pct}%. Alert thresholds at 70% and 90%.`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--pv-surface-3)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={high ? "var(--pv-warning)" : "var(--pv-chart-1)"}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(100, pct) / 100)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: "stroke-dashoffset 600ms var(--pv-ease-emphasized)" }}
        />
        {[70, 90].map((p) => (
          <line key={p} {...tick(p)} stroke="var(--pv-ink)" strokeWidth={2} strokeLinecap="round" />
        ))}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="tabular text-[20px] font-bold leading-6 tracking-[-0.02em]">{pct}%</span>
        <span className="text-[11px] font-medium text-ink-3">of quota</span>
      </div>
    </div>
  );
}

export function Overview() {
  const hydrated = useHydrated();
  const stored = useStore(selQuota);
  const quota: EmailQuotaState = hydrated ? stored : "ok";
  const q = quotaView(quota);
  const signedUp = FUNNEL[1]?.value ?? 1;

  return (
    <main id="main" className="mx-auto flex w-full max-w-[1320px] flex-col gap-6 px-4 pb-16 pt-5 sm:px-6 lg:px-10 lg:pt-8">
      <AdminHeader title="Overview" csvName="overview" csv={() => overviewCsv(quota)} />

      {q.pct >= 90 && q.banner && (
        <div role="status" className="flex flex-col gap-3 rounded-md bg-warning-soft px-4 py-3.5 text-[15px] leading-[21px] text-warning sm:flex-row sm:items-center">
          <span className="flex flex-1 items-start gap-3">
            <AlertTriangle aria-hidden className="mt-0.5 size-5 shrink-0" strokeWidth={1.8} />
            <span>
              <b className="font-semibold">{q.banner.strong}</b> {q.banner.rest}
            </span>
          </span>
          <Button href="#email" variant="secondary" size="sm" className="self-start sm:self-auto">
            Review
          </Button>
        </div>
      )}

      <section aria-label="Key numbers (sample)" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {KPIS.map((k) => (
          <div key={k.label} className="flex min-w-0 flex-col gap-1.5 rounded-[20px] bg-surface p-4 shadow-1 sm:p-5">
            <span className="text-[13px] font-[560] text-ink-3">{k.label}</span>
            <span className="tabular text-[26px] font-[740] leading-8 tracking-[-0.03em] sm:text-[32px] sm:leading-9">{k.value}</span>
            <span className="flex flex-wrap items-center gap-x-1 text-[13px] font-semibold">
              <span className={cn("inline-flex items-center gap-0.5", k.dir === "up" ? "text-accent-soft-ink" : "text-warning")}>
                {k.dir === "up" ? <ArrowUpRight aria-hidden className="size-3.5" strokeWidth={2} /> : <ArrowDownRight aria-hidden className="size-3.5" strokeWidth={2} />}
                <span className="sr-only">{k.dir === "up" ? "up" : "down"}</span>
                {k.delta}
              </span>
              {k.note && <span className="font-medium text-ink-3">{k.note}</span>}
            </span>
          </div>
        ))}
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel id="users" title="Sign-ups by method" meta="Daily, last 30 days">
          <SignupsChart />
        </Panel>
        <Panel title="Users by country" meta="Detected country, after user overrides">
          <BarList label="Users by country" rows={COUNTRIES} />
          <p className="text-[13px] leading-[18px] text-ink-3">Map view available · detected country overridden by users: 3.8%</p>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title="Funnel" meta={`${FUNNEL[0]?.value.toLocaleString("en-GB")} visits · 8.1% signed up. Bars show share of sign-ups.`}>
          <ol className="flex flex-col gap-3" aria-label="Funnel steps">
            {FUNNEL.slice(1).map((f, i) => {
              const prev = FUNNEL[i]?.value ?? f.value;
              const stepPct = Math.round((f.value / prev) * 100);
              const isDrop = f.label === "Profile complete";
              return (
                <li key={f.label} className="grid grid-cols-[minmax(110px,30%)_minmax(0,1fr)] items-center gap-3 text-[14px] sm:grid-cols-[140px_minmax(0,1fr)_190px]">
                  <span className="font-medium">{f.label}</span>
                  <span className="h-6 overflow-hidden rounded-r-[4px] bg-surface-2" aria-hidden>
                    <span
                      className={cn("block h-full rounded-r-[4px]", isDrop ? "bg-[var(--pv-chart-2)]" : "bg-[var(--pv-chart-1)]")}
                      style={{ width: `${Math.max(1.5, (f.value / signedUp) * 100)}%` }}
                    />
                  </span>
                  <span className="tabular col-span-2 text-[13px] text-ink-3 sm:col-span-1 sm:text-right">
                    <b className="font-semibold text-ink">{f.value.toLocaleString("en-GB")}</b> · {f.pct}
                    {i > 0 && <span className="ml-1 whitespace-nowrap">· {stepPct}% of prev.</span>}
                  </span>
                </li>
              );
            })}
          </ol>
          <div className="flex flex-col gap-2 rounded-sm bg-surface-2 p-3.5 text-[14px] leading-5">
            <p className="flex items-start gap-2">
              <ArrowDownRight aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-2" strokeWidth={2} />
              <span>
                <b className="font-semibold">Biggest onboarding drop:</b> Verified → Profile complete (−36%). Highlighted in the lighter colour above.
              </span>
            </p>
            <p className="pl-6 text-ink-3">Upload step drop-off: 22% · CGPA step drop-off: 6%</p>
          </div>
        </Panel>
        <Panel title="Education level & plan" meta="Share of users">
          <BarList label="Education level" rows={LEVELS} max={100} format={(v) => `${v}%`} />
          <dl className="grid grid-cols-2 gap-2.5 text-[13px]">
            {[
              ["Under-18 accounts", "6.2%"],
              ["Guardian approved", "71%"],
              ["Plus (paid)", "121"],
              ["Free", "5,067"],
            ].map(([k, v]) => (
              <div key={k} className="flex flex-col gap-0.5 rounded-sm bg-surface-2 px-3 py-2.5">
                <dt className="text-ink-3">{k}</dt>
                <dd className="tabular text-[15px] font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel
          id="email"
          title="Email & sign-in health"
          meta={
            <>
              Demo quota state: <b className="font-semibold text-ink-2">{QUOTA_LABEL[quota]}</b>
            </>
          }
          action={
            <Button href="/admin/ops#demo" variant="ghost" size="sm" icon={<SlidersHorizontal strokeWidth={1.8} aria-hidden />}>
              Change state
            </Button>
          }
        >
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <QuotaRing pct={q.pct} />
            <div className="flex flex-col gap-1.5 text-[14px] leading-5">
              <span>
                <b className="tabular">{q.sent.toLocaleString("en-GB")}</b> / {q.cap.toLocaleString("en-GB")} sent today
              </span>
              <span className="text-ink-3">Alerts at 70% (sent 11:02) and 90% (sent 13:47)</span>
              <Badge tone={q.pct >= 90 ? "warning" : "success"} icon={q.pct >= 90 ? <AlertTriangle aria-hidden /> : <CheckCircle2 aria-hidden />} className="mt-1 self-start">
                {q.status}
              </Badge>
            </div>
          </div>
          <dl className="grid grid-cols-1 gap-2.5 text-[13px] sm:grid-cols-2">
            {[...EMAIL_STATS.slice(0, 4), { label: "Delayed by quota", value: q.delayed }, EMAIL_STATS[4]!].map((s) => (
              <div key={s.label} className="flex flex-col gap-0.5 rounded-sm bg-surface-2 px-3 py-2.5">
                <dt className="text-ink-3">{s.label}</dt>
                <dd className="tabular font-semibold">{s.value}</dd>
              </div>
            ))}
          </dl>
        </Panel>

        <Panel title="Data quality">
          <ul className="flex flex-col text-[14px] [&>li+li]:border-t [&>li+li]:border-line">
            {DATA_QUALITY.map((d) => (
              <li key={d.label} className="flex items-start justify-between gap-3 py-3 first:pt-0">
                <span className="min-w-0">
                  {d.label}
                  {d.note && <span className="mt-0.5 block text-[13px] text-ink-3">{d.note}</span>}
                </span>
                <Badge tone={d.flag ? "warning" : "neutral"} icon={d.flag ? <AlertTriangle aria-hidden /> : undefined}>
                  <span className="tabular">{d.value}</span>
                </Badge>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel id="insights" title="Insights" meta="Suggested by the analytics review. A person decides.">
        <ul className="grid gap-3 md:grid-cols-3">
          {INSIGHTS.map((ins) => (
            <li key={ins.tag} className="flex flex-col gap-2 rounded-md bg-surface-2 p-4">
              <Badge tone="accent" icon={<Lightbulb aria-hidden />} className="self-start">
                {ins.tag}
              </Badge>
              <p className="text-[15px] leading-[21px]">{ins.text}</p>
            </li>
          ))}
        </ul>
        <p className="text-[13px] text-ink-3">
          Content and privacy work lives in{" "}
          <Link href="/admin/ops" className="font-semibold text-accent-soft-ink underline underline-offset-2">
            Admin operations
          </Link>
          .
        </p>
      </Panel>
    </main>
  );
}
