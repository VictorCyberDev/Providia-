import { AlertTriangle, CheckCircle2, CircleDashed, Unplug } from "lucide-react";
import type { SectionView, TableView, Tile, Tone } from "@/lib/control-room/model";
import { fmtWhen } from "@/lib/control-room/model";

/**
 * Renders one Control Room section view model. Server component: no client JS.
 * Accessibility: every tile has a visible text status (never colour alone), tables have captions and header cells, the
 * measurement details are native <details> (keyboard operable), and wide tables scroll in a focusable region.
 */

const toneMark: Record<Tone, { text: string; icon: typeof CheckCircle2; cls: string }> = {
  neutral: { text: "Measured", icon: CheckCircle2, cls: "text-ink-3" },
  good: { text: "Good", icon: CheckCircle2, cls: "text-success" },
  attention: { text: "Needs a look", icon: AlertTriangle, cls: "text-warning" },
  critical: { text: "Critical", icon: AlertTriangle, cls: "text-danger" },
};

function StatusMark({ tile }: { tile: Tile }) {
  if (tile.state === "not_connected") return <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-ink-3"><Unplug aria-hidden className="size-3.5" strokeWidth={1.8} />Not connected</span>;
  if (tile.state === "unavailable") return <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-warning"><AlertTriangle aria-hidden className="size-3.5" strokeWidth={1.8} />Unavailable</span>;
  const m = toneMark[tile.tone];
  const Icon = m.icon;
  return <span className={`inline-flex items-center gap-1 text-[12px] font-semibold ${m.cls}`}><Icon aria-hidden className="size-3.5" strokeWidth={1.8} />{m.text}</span>;
}

function TileCard({ tile }: { tile: Tile }) {
  const missing = tile.value === null;
  return (
    <article aria-labelledby={`tile-${tile.id}`} className="flex min-w-0 flex-col gap-1.5 rounded-lg bg-surface-2 p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 id={`tile-${tile.id}`} className="text-[13px] font-semibold text-ink-2">{tile.label}</h3>
        <StatusMark tile={tile} />
      </div>
      {missing ? (
        <p className="text-[14px] leading-5 text-ink-2">{tile.reason ?? "No measurement available."}</p>
      ) : (
        <>
          <p className="tabular break-words text-[22px] font-[700] leading-7 tracking-[-0.02em] text-ink">{tile.value}</p>
          {tile.detail && <p className="text-[13px] leading-[18px] text-ink-3">{tile.detail}</p>}
          {tile.reason && <p className="text-[12px] leading-4 text-ink-3">{tile.reason}</p>}
        </>
      )}
      <details className="mt-1 text-[12px] leading-[17px] text-ink-3">
        <summary className="cursor-pointer font-semibold text-ink-2">How this is measured</summary>
        <dl className="mt-1.5 grid gap-1">
          <div><dt className="inline font-semibold">Definition: </dt><dd className="inline">{tile.definition}</dd></div>
          <div><dt className="inline font-semibold">Window: </dt><dd className="inline">{tile.window}</dd></div>
          <div><dt className="inline font-semibold">Source: </dt><dd className="inline break-words">{tile.source}</dd></div>
          <div><dt className="inline font-semibold">As of: </dt><dd className="inline"><time dateTime={tile.asOf}>{fmtWhen(tile.asOf)}</time></dd></div>
          <div><dt className="inline font-semibold">Confidence: </dt><dd className="inline">{tile.confidence}</dd></div>
        </dl>
      </details>
    </article>
  );
}

function DataTable({ table, sectionId }: { table: TableView; sectionId: string }) {
  const capId = `${sectionId}-${table.id}-cap`;
  return (
    <div className="min-w-0">
      {table.state !== "ok" ? (
        <div className="rounded-md bg-surface-2 px-4 py-3 text-[14px] text-ink-2">
          <p className="font-semibold text-ink">{table.caption}</p>
          <p className="mt-0.5">{table.reason}</p>
        </div>
      ) : table.empty ? (
        <div className="rounded-md bg-surface-2 px-4 py-3 text-[14px] text-ink-2">
          <p className="font-semibold text-ink">{table.caption}</p>
          <p className="mt-0.5">{table.empty}</p>
        </div>
      ) : (
        <div role="region" aria-labelledby={capId} tabIndex={0} className="overflow-x-auto rounded-md">
          <table className="w-full min-w-[420px] border-collapse text-left text-[13px]">
            <caption id={capId} className="pb-2 text-left text-[14px] font-semibold text-ink">{table.caption}</caption>
            <thead>
              <tr className="border-b border-line">
                {table.columns.map((c) => <th key={c} scope="col" className="px-2 py-1.5 text-[12px] font-semibold uppercase tracking-[0.04em] text-ink-3">{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, i) => (
                <tr key={i} className="border-b border-line last:border-0">
                  {row.map((cell, j) => j === 0
                    ? <th key={j} scope="row" className="px-2 py-1.5 align-top font-semibold text-ink">{cell}</th>
                    : <td key={j} className="tabular px-2 py-1.5 align-top text-ink-2">{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {table.note && <p className="mt-1.5 text-[12px] leading-4 text-ink-3">{table.note}</p>}
    </div>
  );
}

export function SectionPanel({ view }: { view: SectionView }) {
  const hid = `${view.id}-h`;
  return (
    <section id={view.id} aria-labelledby={hid} className="flex min-w-0 scroll-mt-32 flex-col gap-4 rounded-lg bg-surface p-5 shadow-1 sm:p-[22px] lg:scroll-mt-6">
      <div>
        <h2 id={hid} className="text-[19px] font-bold leading-6 text-ink">{view.title}</h2>
        <p className="mt-1 max-w-[860px] text-[13px] leading-[18px] text-ink-3">{view.summary}</p>
        {view.asOf && <p className="mt-1 text-[12px] text-ink-3">As of <time dateTime={view.asOf}>{fmtWhen(view.asOf)}</time>{view.state === "partial" ? " · some measurements below are not connected or unavailable" : ""}</p>}
      </div>
      {view.state === "unavailable" && view.tiles.length === 0 ? (
        <div role="status" className="flex items-start gap-2 rounded-md bg-warning-soft px-4 py-3 text-[14px] text-warning">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" strokeWidth={1.8} />
          <p>{view.reason ?? "unavailable"}. The other sections are not affected; reload to try again.</p>
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{view.tiles.map((t) => <TileCard key={t.id} tile={t} />)}</div>
          <div className="grid gap-5 xl:grid-cols-2">{view.tables.map((t) => <DataTable key={t.id} table={t} sectionId={view.id} />)}</div>
        </>
      )}
    </section>
  );
}

export function SectionSkeleton({ id, title }: { id: string; title: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} aria-busy="true" className="flex scroll-mt-32 flex-col gap-3 rounded-lg bg-surface p-5 shadow-1 sm:p-[22px] lg:scroll-mt-6">
      <h2 id={`${id}-h`} className="text-[19px] font-bold leading-6 text-ink">{title}</h2>
      <p role="status" className="flex items-center gap-2 text-[14px] text-ink-3"><CircleDashed aria-hidden className="size-4" strokeWidth={1.8} />Loading this section. The rest of the page is already usable.</p>
    </section>
  );
}
