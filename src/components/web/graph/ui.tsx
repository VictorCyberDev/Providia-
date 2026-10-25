import Link from "next/link";
import type { ReactNode } from "react";
import { Chip } from "@/components/learn/ui";
import { SITE_URL } from "@/lib/config";
import { serializeJsonLd } from "@/lib/discovery/jsonld";
import type { DiscoveryEntity } from "@/lib/discovery/entities";
import { relatedLinks } from "@/lib/discovery/related-links";
import { levelLabel } from "@/domain/career/evidence";
import type { Importance, Level } from "@/domain/career/types";
import { breadcrumbJsonLd, evidenceLevelInfo, type Crumb } from "./model";

/** Server-rendered building blocks for the public graph pages. No client components, no state, no scripts beyond JSON-LD. */

export const h1Class = "text-[32px] font-[740] leading-[38px] tracking-[-0.03em] lg:text-[44px] lg:leading-[50px]";
export const h2Class = "text-[23px] font-[700] leading-[30px] tracking-[-0.02em] text-ink";
export const linkClass = "font-semibold text-accent-soft-ink underline underline-offset-[3px] hover:text-ink";

export const fmtDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** One entity link, or plain text when no page answers for it (so a link never leads to a 404). */
export function EntityLink({ href, children }: { href: string | null; children: ReactNode }) {
  return href ? <Link href={href} prefetch={false} className={linkClass}>{children}</Link> : <span className="font-semibold text-ink">{children}</span>;
}

export function JsonLdScript({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}

/**
 * Page wrapper: breadcrumb (visible nav and BreadcrumbList JSON-LD generated from the same list, so they cannot disagree),
 * the entity's own JSON-LD, then the page body.
 */
export function GraphShell({ crumbs, entityLd, children }: { crumbs: Crumb[]; entityLd?: Record<string, unknown> | null; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[1100px] px-5 pb-20 pt-6 lg:pt-12">
      {entityLd && <JsonLdScript data={entityLd} />}
      <JsonLdScript data={breadcrumbJsonLd(crumbs, SITE_URL)} />
      <nav aria-label="Breadcrumb" className="mb-4 text-[14px] text-ink-3">
        <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {crumbs.map((c, i) => (
            <li key={c.path} className="flex items-center gap-2">
              {i > 0 && <span aria-hidden="true">/</span>}
              {i < crumbs.length - 1 ? <Link href={c.path} prefetch={false} className="hover:text-ink hover:underline">{c.name}</Link> : <span aria-current="page" className="text-ink-2">{c.name}</span>}
            </li>
          ))}
        </ol>
      </nav>
      {children}
    </div>
  );
}

export function PageHeader({ eyebrow, title, lede, children }: { eyebrow: string; title: string; lede: string; children?: ReactNode }) {
  return (
    <header className="mb-8 flex max-w-3xl flex-col gap-3">
      <p className="text-[13px] font-semibold uppercase tracking-[0.07em] text-ink-3">{eyebrow}</p>
      <h1 className={h1Class}>{title}</h1>
      <p className="text-[18px] leading-[27px] text-ink-2">{lede}</p>
      {children}
    </header>
  );
}

export function Section({ id, title, intro, children }: { id: string; title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-h`} className="mt-10 flex flex-col gap-3">
      <h2 id={`${id}-h`} className={h2Class}>{title}</h2>
      {intro && <div className="max-w-3xl text-[16px] leading-[25px] text-ink-2">{intro}</div>}
      {children}
    </section>
  );
}

/** A real table with a caption, column headers and (optionally) row headers. The wrapper scrolls inside itself, never the page. */
export function DataTable({ caption, head, children, label }: { caption: string; head: string[]; children: ReactNode; label: string }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="overflow-x-auto rounded-lg bg-surface shadow-1 outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
      <table className="w-full min-w-[640px] border-collapse text-left text-[15px] leading-[22px] text-ink-2">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line bg-surface-2 text-[13px] font-semibold uppercase tracking-[0.04em] text-ink-3">
            {head.map((h) => <th key={h} scope="col" className="px-4 py-3 align-bottom">{h}</th>)}
          </tr>
        </thead>
        <tbody className="[&_td]:align-top [&_td]:px-4 [&_td]:py-3 [&_th]:px-4 [&_th]:py-3 [&_th]:align-top [&_tr]:border-b [&_tr]:border-line [&_tr:last-child]:border-b-0">{children}</tbody>
      </table>
    </div>
  );
}

export function PlainList({ children }: { children: ReactNode }) {
  return <ul className="flex flex-col gap-2 text-[16px] leading-[24px] text-ink-2">{children}</ul>;
}
export const Empty = ({ children }: { children: ReactNode }) => <p className="max-w-3xl rounded-lg bg-surface-2 px-4 py-3 text-[15px] leading-6 text-ink-2">{children}</p>;

export const IMPORTANCE_LABEL: Record<Importance, string> = { core: "Core", important: "Important", supporting: "Supporting" };
export const ImportanceChip = ({ value }: { value: Importance }) => <Chip tone={value === "core" ? "accent" : "neutral"}>{IMPORTANCE_LABEL[value]}</Chip>;
export const LevelChip = ({ level }: { level: Level }) => <Chip>{levelLabel(level)}</Chip>;

/** Last updated (when the source recorded one) and the provenance statement, on every page. Unknown dates are said to be unknown. */
export function Provenance({ entity, extra }: { entity: DiscoveryEntity; extra?: ReactNode }) {
  return (
    <aside aria-labelledby="provenance-h" className="mt-12 rounded-lg bg-surface p-5 shadow-1">
      <h2 id="provenance-h" className="text-[19px] font-[680] text-ink">Sources and basis</h2>
      <p className="mt-2 max-w-3xl text-[15px] leading-6 text-ink-2">{entity.provenance.statement}</p>
      {extra && <div className="mt-2 max-w-3xl text-[15px] leading-6 text-ink-2">{extra}</div>}
      <p className="mt-3 text-[14px] text-ink-3">
        {entity.updatedAt ? <>Last updated <time dateTime={entity.updatedAt.slice(0, 10)}>{fmtDate(entity.updatedAt)}</time> ({entity.updatedBasis}).</> : <>Last updated: not recorded for this page ({entity.updatedBasis}).</>}
      </p>
    </aside>
  );
}

/** Related links from the discovery relationship records, as crawlable <nav> groups of plain links. */
export function RelatedNav({ entity }: { entity: DiscoveryEntity }) {
  const groups = relatedLinks(entity, SITE_URL);
  if (!groups.length) return null;
  return (
    <div className="mt-10 grid gap-6 sm:grid-cols-2">
      {groups.map((g) => (
        <nav key={g.rel} aria-label={g.heading} className="min-w-0">
          <h2 className="text-[17px] font-[680] text-ink">{g.heading}</h2>
          <ul className="mt-2 flex flex-col gap-1.5 text-[15px] leading-[22px]">
            {g.links.map((l) => <li key={l.href}><Link href={l.href} prefetch={false} className={linkClass}>{l.text}</Link></li>)}
          </ul>
        </nav>
      ))}
    </div>
  );
}

/** The shared explanation of Providia's evidence levels. Derived from the evidence rules, so it cannot drift from them. */
export function EvidenceLevels({ highlight = [], headingId = "evidence-levels", intro }: { highlight?: Level[]; headingId?: string; intro?: ReactNode }) {
  const rows = evidenceLevelInfo();
  return (
    <section aria-labelledby={`${headingId}-h`} className="mt-10 flex flex-col gap-3">
      <h2 id={`${headingId}-h`} className={h2Class}>Providia evidence levels</h2>
      <div className="max-w-3xl text-[16px] leading-[25px] text-ink-2">
        {intro ?? <p>A level is the strongest thing Providia can actually vouch for, not how many lessons were clicked. A learner&rsquo;s own claim reaches only &ldquo;Claimed&rdquo;; higher levels need a server-scored assessment, a rubric-judged artifact, or an outside validator. AI never decides a level.</p>}
      </div>
      <DataTable caption="Providia evidence levels, from weakest to strongest" label="Evidence levels table" head={["Level", "What it means", "Established by", "Vouched for by"]}>
        {rows.map((r) => (
          <tr key={r.level}>
            <th scope="row" className="whitespace-nowrap font-semibold text-ink">
              {r.label}
              {highlight.includes(r.level) && <span className="mt-1 block text-[12px] font-semibold text-accent-soft-ink">Used on this page</span>}
            </th>
            <td>{r.meaning}</td>
            <td>{r.established.length ? r.established.join("; ") : "Nothing recorded"}</td>
            <td>{r.vouchedBy.length ? r.vouchedBy.join("; ") : "Not applicable"}</td>
          </tr>
        ))}
      </DataTable>
    </section>
  );
}
