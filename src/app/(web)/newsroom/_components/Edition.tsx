import Link from "next/link";
import { displayDate } from "@/domain/authority/facts";
import type { AssetView } from "@/lib/today/view";
import { Blocks } from "./Blocks";

/** The five news sections are always shown; an empty one says so. Spotlights appear only when there is one. */
const NEWS_SECTIONS = ["Newly verified", "New funding", "Internships and fellowships", "Closing soon", "Verified changes"];

export function EditionBody({ view, sections, archive }: { view: AssetView; sections: Array<{ heading: string; items: Array<{ headline: string; path: string }> }>; archive: Array<{ date: string; noNews: boolean | null; itemCount: number | null }> }) {
  const by = new Map(sections.map((s) => [s.heading, s.items]));
  const spotlights = sections.filter((s) => !NEWS_SECTIONS.includes(s.heading));
  return (
    <article className="mx-auto max-w-[760px] px-5 pb-16 pt-6 lg:pt-14">
      <header className="mb-8 flex flex-col gap-3">
        <p className="text-[13px] font-semibold uppercase tracking-[0.07em] text-ink-3">Providia Today · {view.editionDate ? displayDate(view.editionDate) : ""}</p>
        <h1 className="text-[30px] font-[740] leading-[36px] tracking-[-0.03em] lg:text-[40px] lg:leading-[46px]">{view.title}</h1>
        <p className="text-[18px] leading-[27px] text-ink-2">{view.summary}</p>
        <p className="text-[14px] text-ink-3">
          {view.updatedOn ? `Facts last recorded ${displayDate(view.updatedOn)}` : "No fact date recorded"} · every line links to the listing it comes from
          {view.origin === "live" ? " · compiled from Providia's verified data when you opened this page" : ""}
        </p>
        {view.needsUpdate && <p role="note" className="rounded-lg bg-surface p-3 text-[14px] text-ink-2 shadow-1">A fact on this edition changed after it was written. Open the listings for the current details.</p>}
      </header>

      {view.noNews && (
        <p role="note" className="mb-8 rounded-lg bg-surface p-4 text-[16px] leading-[24px] text-ink-2 shadow-1">
          A quiet day, and that is fine: nothing was newly verified, no recorded change and no deadline in the next two weeks. The picks below are evergreen, not news.
        </p>
      )}

      <div className="flex flex-col gap-8">
        <section aria-labelledby="news-h" className="flex flex-col gap-5">
          <h2 id="news-h" className="text-[22px] font-bold leading-[28px] tracking-[-0.02em]">News</h2>
          {NEWS_SECTIONS.map((h) => (
            <div key={h} className="flex flex-col gap-1.5">
              <h3 className="text-[16px] font-semibold text-ink">{h}</h3>
              {(by.get(h) ?? []).length ? (
                <ul className="flex flex-col gap-1.5 text-[16px] leading-[24px]">
                  {by.get(h)!.map((i) => <li key={`${h}${i.path}`}><Link href={i.path} className="text-accent-soft-ink hover:underline">{i.headline}</Link></li>)}
                </ul>
              ) : (
                <p className="text-[15px] text-ink-3">Nothing to report today.</p>
              )}
            </div>
          ))}
        </section>

        {spotlights.length > 0 && (
          <section aria-labelledby="spot-h" className="flex flex-col gap-4">
            <h2 id="spot-h" className="text-[22px] font-bold leading-[28px] tracking-[-0.02em]">Evergreen picks</h2>
            <p className="text-[14px] text-ink-3">Chosen by a fixed rule from Providia&apos;s verified listings, career framework and courses. They are not news.</p>
            {spotlights.map((s) => (
              <div key={s.heading} className="flex flex-col gap-1">
                <h3 className="text-[16px] font-semibold text-ink">{s.heading}</h3>
                <ul className="text-[16px] leading-[24px]">{s.items.map((i) => <li key={i.path}><Link href={i.path} className="text-accent-soft-ink hover:underline">{i.headline}</Link></li>)}</ul>
              </div>
            ))}
          </section>
        )}

        <Blocks blocks={view.blocks} />

        {view.officialSources.length > 0 && (
          <section aria-labelledby="src-h" className="flex flex-col gap-2">
            <h2 id="src-h" className="text-[22px] font-bold leading-[28px] tracking-[-0.02em]">Official sources</h2>
            <ul className="flex flex-col gap-1 text-[14px] leading-[20px]">
              {view.officialSources.slice(0, 40).map((u) => <li key={u}><a href={u} rel="noopener noreferrer" className="break-all text-accent-soft-ink underline underline-offset-2">{u}</a></li>)}
            </ul>
          </section>
        )}

        <section aria-labelledby="arch-h" className="flex flex-col gap-2">
          <h2 id="arch-h" className="text-[22px] font-bold leading-[28px] tracking-[-0.02em]">Archive</h2>
          <ul className="flex flex-col gap-1 text-[16px]">
            {archive.map((a) => (
              <li key={a.date}>
                <Link href={`/today/${a.date}`} className="text-accent-soft-ink hover:underline">{displayDate(a.date)}</Link>
                <span className="text-ink-3">{a.noNews ? " · no news" : a.itemCount !== null ? ` · ${a.itemCount} ${a.itemCount === 1 ? "page" : "pages"}` : ""}</span>
              </li>
            ))}
          </ul>
          <p className="text-[14px] text-ink-3">Editions are stored when they are published. <Link href="/newsroom" className="text-accent-soft-ink underline underline-offset-2">Newsroom</Link> · <Link href="/newsroom/feed.xml" className="text-accent-soft-ink underline underline-offset-2">Atom feed</Link></p>
        </section>
      </div>
    </article>
  );
}
