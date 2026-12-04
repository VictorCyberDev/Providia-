import type { Metadata } from "next";
import Link from "next/link";
import { CourseCard } from "@/components/learn/CourseCard";
import { btn } from "@/components/learn/ui";
import { JsonLd } from "@/components/web/JsonLd";
import { SITE_URL } from "@/lib/config";
import { LEVELS, SCHOOLS, catalogueHref, filterCourses, paginate, parseCatalogueQuery, sortCourses, type CardCourse } from "@/lib/learn/catalogue";
import { allSummaries } from "@/lib/learn/source";

type Search = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const q = parseCatalogueQuery(await searchParams);
  const filtered = Boolean(q.q || q.school || q.cluster || q.level);
  return {
    title: "Providia Learn: courses in AI, software, leadership and careers",
    description: "Structured courses with lessons, checkpoint questions, a scored assessment and a project. Reading is free; an account saves progress and issues a verifiable completion certificate.",
    alternates: { canonical: q.page > 1 && !filtered ? `/learn?page=${q.page}` : "/learn" },
    robots: filtered ? { index: false, follow: true } : undefined,
  };
}

const field = "h-12 w-full rounded-[12px] border border-line bg-surface px-3.5 text-[16px] text-ink";

export default async function LearnCatalogue({ searchParams }: { searchParams: Search }) {
  const query = parseCatalogueQuery(await searchParams);
  const summaries: CardCourse[] = sortCourses(allSummaries());
  const clusters = [...new Set(summaries.filter((c) => !query.school || c.school === query.school).map((c) => c.cluster))].sort();
  const matches = filterCourses(summaries, query);
  const page = paginate(matches, query.page);
  const filtered = Boolean(query.q || query.school || query.cluster || query.level);

  return (
    <div className="mx-auto max-w-[1100px] px-5 pb-20 pt-6 lg:pt-14">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "Providia Learn",
          url: `${SITE_URL}/learn`,
          isPartOf: { "@type": "WebSite", name: "Providia", url: SITE_URL },
          mainEntity: { "@type": "ItemList", numberOfItems: page.total, itemListElement: page.items.map((c, i) => ({ "@type": "ListItem", position: page.from + i, url: `${SITE_URL}/learn/${c.slug}`, name: c.title })) },
        }}
      />
      <header data-testid="expressive-learn" className="mb-8 flex flex-col gap-3 rounded-xl border border-line bg-accent-soft px-5 py-6 sm:px-8 sm:py-8">
        <p className="text-[13px] font-semibold uppercase tracking-[0.07em] text-ink-3">Providia Learn</p>
        <h1 className="text-[32px] font-[740] leading-[38px] tracking-[-0.03em] lg:text-[44px] lg:leading-[50px]">Learn a skill, then show what you can do</h1>
        <p className="text-[18px] leading-[27px] text-ink-2">Every course has lessons you can read for free, checkpoint questions, a scored assessment and a project. A certificate records that you completed a course. It is not an accreditation.</p>
        <p className="text-sm font-semibold text-accent-soft-ink">Read a lesson <span aria-hidden="true">→</span> try an exercise <span aria-hidden="true">→</span> build a project</p>
      </header>

      <form method="get" action="/learn" role="search" aria-label="Find a course" className="mb-8 grid gap-3 rounded-lg bg-surface p-4 shadow-1 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto] lg:items-end">
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-ink-3 sm:col-span-2 lg:col-span-1">
          Search courses
          <input type="search" name="q" defaultValue={query.q} maxLength={80} placeholder="Topic or skill" className={field} />
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-ink-3">
          School
          <select name="school" defaultValue={query.school} className={field}>
            <option value="">All schools</option>
            {SCHOOLS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-ink-3">
          Cluster
          <select name="cluster" defaultValue={query.cluster} className={field}>
            <option value="">All clusters</option>
            {clusters.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-ink-3">
          Level
          <select name="level" defaultValue={query.level} className={field}>
            <option value="">Any level</option>
            {LEVELS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </label>
        <button type="submit" className={btn.primary}>Show courses</button>
      </form>

      <p className="mb-4 text-[14px] text-ink-3" role="status">
        {page.total === 0 ? "No courses to show." : `Showing ${page.from} to ${page.to} of ${page.total} ${page.total === 1 ? "course" : "courses"}`}
        {filtered && <> · <Link href="/learn" className="text-accent-soft-ink underline underline-offset-2">Clear filters</Link></>}
      </p>

      {page.items.length === 0 ? (
        <div className="rounded-lg bg-surface p-8 text-center shadow-1">
          <h2 className="text-xl font-semibold text-ink">{filtered ? "No course matches those filters" : "No courses are published in this catalogue yet"}</h2>
          <p className="mx-auto mt-2 max-w-md text-[15px] leading-6 text-ink-3">{filtered ? "Try a different word, or clear a filter." : "Published courses appear here as soon as they pass our content checks."}</p>
          {filtered && <p className="mt-5"><Link href="/learn" className={btn.secondary}>Clear filters</Link></p>}
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{page.items.map((c) => <CourseCard key={c.slug} c={c} />)}</ul>
      )}

      {page.pages > 1 && (
        <nav aria-label="Course pages" className="mt-8 flex items-center justify-between gap-3">
          {page.page > 1 ? <Link rel="prev" href={catalogueHref(query, { page: page.page - 1 })} className={btn.secondary}>Previous</Link> : <span />}
          <span className="text-[14px] text-ink-3">Page {page.page} of {page.pages}</span>
          {page.page < page.pages ? <Link rel="next" href={catalogueHref(query, { page: page.page + 1 })} className={btn.secondary}>Next</Link> : <span />}
        </nav>
      )}
    </div>
  );
}
