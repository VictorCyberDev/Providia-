import Link from "next/link";
import type { Block, BlockRow } from "@/domain/authority/types";

/**
 * Renders the structured blocks of a compiled asset as plain server-rendered HTML (no client JavaScript): headings, definition lists
 * and tables. A cell with no value is shown as "Not confirmed": unknown stays unknown, it is never filled in.
 */
const humanize = (k: string) => k.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

function linkLabel(path: string): string {
  if (path.startsWith("/newsroom/")) return "Read more";
  if (path.startsWith("/opportunities/")) return "Open the listing";
  if (path.startsWith("/learn/")) return "Open the course";
  if (path.startsWith("/app/")) return "Open in Providia (sign in)";
  return "Open";
}

const isUrl = (v: string) => /^https:\/\/[^\s]+$/.test(v);

function Cell({ v }: { v: string | number | boolean | null }) {
  if (v === null || v === "") return <span className="text-ink-3">Not confirmed</span>;
  if (typeof v === "boolean") return <>{v ? "Yes" : "No"}</>;
  if (typeof v === "string" && isUrl(v)) return <a href={v} rel="noopener noreferrer" className="break-all text-accent-soft-ink underline underline-offset-2">{v}</a>;
  return <>{String(v)}</>;
}

function Rows({ rows }: { rows: BlockRow[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((r, i) => (
        <li key={i} className="rounded-lg bg-surface p-4 shadow-1">
          <dl className="grid gap-x-4 gap-y-1.5 text-[15px] leading-[22px] sm:grid-cols-[170px_1fr]">
            {Object.entries(r.cells).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-ink-3">{humanize(k)}</dt>
                <dd className="text-ink"><Cell v={v} /></dd>
              </div>
            ))}
          </dl>
          {r.path && <p className="mt-3 text-[14px]"><Link href={r.path} className="font-semibold text-accent-soft-ink hover:underline">{linkLabel(r.path)}</Link></p>}
        </li>
      ))}
    </ul>
  );
}

function Provenance({ rows }: { rows: BlockRow[] }) {
  return (
    <div className="overflow-x-auto rounded-lg bg-surface shadow-1">
      <table className="w-full min-w-[480px] text-left text-[14px] leading-[20px]">
        <thead>
          <tr className="border-b border-line text-ink-3">
            <th scope="col" className="px-4 py-2.5 font-semibold">Fact</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">Checked</th>
            <th scope="col" className="px-4 py-2.5 font-semibold">Recorded from</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-line last:border-0">
              <td className="px-4 py-2.5 text-ink">{String(r.cells.field ?? "")}</td>
              <td className="px-4 py-2.5 text-ink-2"><Cell v={(r.cells.checked as string | null) ?? null} /></td>
              <td className="px-4 py-2.5 text-ink-2"><Cell v={(r.cells.source as string | null) ?? null} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <div className="flex flex-col gap-8">
      {blocks.filter((b) => b.type !== "index").map((b) => (
        <section key={b.id} aria-labelledby={`${b.id}-h`} className="flex flex-col gap-3">
          {b.type === "prose" ? (
            <p id={`${b.id}-h`} className="text-[14px] leading-[21px] text-ink-3">{b.heading.text}</p>
          ) : (
            <h2 id={`${b.id}-h`} className="text-[22px] font-bold leading-[28px] tracking-[-0.02em] text-ink">{b.heading.text}</h2>
          )}
          {b.intro && <p className="text-[16px] leading-[24px] text-ink-2">{b.intro.text}</p>}
          {b.rows.length > 0 && (b.type === "provenance" ? <Provenance rows={b.rows} /> : <Rows rows={b.rows} />)}
        </section>
      ))}
    </div>
  );
}
