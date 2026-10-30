"use client";
import type { ReactNode } from "react";
import { Panel } from "./Panel";

/** Shared bits for the growth control-plane pages: a page header, a load-state notice and a simple table. */
export function PageHead({ title, sub }: { title: string; sub?: string }) {
  return (
    <header>
      <h1 className="text-[28px] font-[720] leading-[34px] tracking-[-0.03em] text-ink">{title}</h1>
      {sub && <p className="mt-1 text-[15px] text-ink-3">{sub}</p>}
    </header>
  );
}

export function LoadState({ state }: { state: "loading" | "ready" | "offline" | "error" }) {
  if (state === "offline") return <p className="rounded-md bg-surface-2 px-4 py-3 text-[14px] text-ink-3">This page shows data when the site is connected to Supabase.</p>;
  if (state === "error") return <p className="rounded-md bg-warning-soft px-4 py-3 text-[14px] text-warning">Couldn’t load this. Refresh to try again.</p>;
  if (state === "loading") return <p className="text-[14px] text-ink-3">Loading…</p>;
  return null;
}

export interface Col<T> { label: string; cell: (row: T) => ReactNode; className?: string }

export function Table<T>({ title, meta, rows, cols, empty = "Nothing here yet.", rowKey }: { title: string; meta?: ReactNode; rows: T[]; cols: Array<Col<T>>; empty?: string; rowKey: (r: T) => string }) {
  return (
    <Panel title={title} meta={meta}>
      {rows.length === 0 ? (
        <p className="text-[14px] text-ink-3">{empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-[14px]">
            <thead>
              <tr className="text-[12px] uppercase tracking-[0.05em] text-ink-3">
                {cols.map((c) => (
                  <th key={c.label} scope="col" className="py-2 pr-4 font-semibold">
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={rowKey(r)}>
                  {cols.map((c) => (
                    <td key={c.label} className={`py-2.5 pr-4 align-top ${c.className ?? ""}`}>
                      {c.cell(r)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

export const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "never");
