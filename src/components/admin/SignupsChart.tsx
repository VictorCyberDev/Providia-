"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Table2, BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SIGNUP_DAYS, SIGNUP_SHARE, fmtDay } from "./data";

const H = 200; // plot height
const PAD_L = 34; // y-axis labels
const PAD_B = 22; // x-axis labels
const GAP = 2; // surface gap between stacked segments

function topRounded(x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h);
  if (h <= 0) return "";
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}

/**
 * Sign-ups by method — stacked daily bars (note n30: replaced the pie chart).
 * Email/Google use a validated colour-safe pair that also differs in lightness,
 * with a legend + share labels, hover/keyboard readout and a table view.
 */
export function SignupsChart() {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  const [active, setActive] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const readoutId = useId();

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [table]);

  const max = useMemo(() => {
    const m = Math.max(...SIGNUP_DAYS.map((d) => d.email + d.google));
    return Math.ceil(m / 50) * 50;
  }, []);
  const n = SIGNUP_DAYS.length;
  const plotW = w - PAD_L;
  const step = plotW / n;
  const barW = Math.max(3, Math.min(16, step * 0.62));
  const y = (v: number) => (v / max) * H;
  const ticks = [0, max / 2, max];
  const cur = active !== null ? SIGNUP_DAYS[active] : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] font-medium text-ink-2" aria-label="Legend">
          <li className="flex items-center gap-2">
            <span aria-hidden className="size-3 rounded-[3px] bg-[var(--pv-chart-1)]" />
            Email · <span className="tabular font-semibold text-ink">{SIGNUP_SHARE.email}%</span>
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden className="size-3 rounded-[3px] bg-[var(--pv-chart-2)]" />
            Google · <span className="tabular font-semibold text-ink">{SIGNUP_SHARE.google}%</span>
          </li>
        </ul>
        <Button
          variant="ghost"
          size="sm"
          aria-pressed={table}
          icon={table ? <BarChart3 strokeWidth={1.8} aria-hidden /> : <Table2 strokeWidth={1.8} aria-hidden />}
          onClick={() => setTable((t) => !t)}
        >
          {table ? "View as chart" : "View as table"}
        </Button>
      </div>

      {table ? (
        <div className="max-h-[280px] overflow-auto rounded-sm border border-line">
          <table className="w-full text-left text-[14px]">
            <caption className="sr-only">Daily sign-ups by method, last 30 days (sample data)</caption>
            <thead className="sticky top-0 bg-surface-2 text-[12px] uppercase tracking-[0.04em] text-ink-3">
              <tr>
                <th scope="col" className="px-3 py-2 font-semibold">Day</th>
                <th scope="col" className="px-3 py-2 text-right font-semibold">Email</th>
                <th scope="col" className="px-3 py-2 text-right font-semibold">Google</th>
                <th scope="col" className="px-3 py-2 text-right font-semibold">Total</th>
              </tr>
            </thead>
            <tbody className="tabular [&>tr+tr]:border-t [&>tr+tr]:border-line">
              {SIGNUP_DAYS.map((d) => (
                <tr key={d.date}>
                  <th scope="row" className="px-3 py-1.5 font-medium">{fmtDay(d.date)}</th>
                  <td className="px-3 py-1.5 text-right">{d.email}</td>
                  <td className="px-3 py-1.5 text-right">{d.google}</td>
                  <td className="px-3 py-1.5 text-right font-semibold">{d.email + d.google}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <p id={readoutId} aria-live="polite" className="tabular min-h-5 text-[13px] leading-5 text-ink-3">
            {cur ? (
              <>
                <b className="font-semibold text-ink">{fmtDay(cur.date)}</b> · Email {cur.email} · Google {cur.google} · Total {cur.email + cur.google}
              </>
            ) : (
              "Hover or use arrow keys to read a day."
            )}
          </p>
          <div
            ref={wrap}
            tabIndex={0}
            role="group"
            aria-label="Daily sign-ups by method, last 30 days. Use left and right arrow keys to read each day, or switch to the table view."
            aria-describedby={readoutId}
            className="rounded-sm"
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                e.preventDefault();
                setActive((a) => {
                  const base = a ?? (e.key === "ArrowRight" ? -1 : n);
                  return Math.max(0, Math.min(n - 1, base + (e.key === "ArrowRight" ? 1 : -1)));
                });
              }
              if (e.key === "Escape") setActive(null);
            }}
            onBlur={() => setActive(null)}
            onPointerLeave={() => setActive(null)}
          >
            <svg width={w} height={H + PAD_B + 8} className="block max-w-full overflow-visible" aria-hidden>
              <g transform="translate(0,8)">
                {ticks.map((t) => (
                  <g key={t}>
                    <line x1={PAD_L} x2={w} y1={H - y(t)} y2={H - y(t)} stroke="var(--pv-line)" strokeWidth={1} />
                    <text x={PAD_L - 8} y={H - y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--pv-ink-3)" className="tabular">
                      {t}
                    </text>
                  </g>
                ))}
                {SIGNUP_DAYS.map((d, i) => {
                  const x = PAD_L + i * step + (step - barW) / 2;
                  const he = y(d.email);
                  const hg = Math.max(0, y(d.google) - GAP);
                  const dim = active !== null && active !== i;
                  return (
                    <g key={d.date} opacity={dim ? 0.45 : 1} onPointerEnter={() => setActive(i)}>
                      <rect x={PAD_L + i * step} y={0} width={step} height={H} fill="transparent" />
                      <rect x={x} y={H - he} width={barW} height={he} fill="var(--pv-chart-1)" />
                      <path d={topRounded(x, H - he - GAP - hg, barW, hg, 4)} fill="var(--pv-chart-2)" />
                    </g>
                  );
                })}
                {[0, Math.floor(n / 2), n - 1].map((i) => {
                  const d = SIGNUP_DAYS[i];
                  if (!d) return null;
                  const x = PAD_L + i * step + step / 2;
                  return (
                    <text key={i} x={x} y={H + 16} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} fontSize={11} fill="var(--pv-ink-3)">
                      {fmtDay(d.date)}
                    </text>
                  );
                })}
              </g>
            </svg>
          </div>
        </>
      )}
    </div>
  );
}
