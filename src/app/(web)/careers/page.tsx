import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getGraph, liveKeys } from "@/components/web/graph/load";
import { SCHOOL_NAMES, paginate, parsePage, roleView, schoolName, type RoleView } from "@/components/web/graph/model";
import { graphMetadata } from "@/components/web/graph/seo";
import { Card, Pager, collectionLd } from "@/components/web/graph/lists";
import { GraphShell, JsonLdScript, PageHeader, linkClass } from "@/components/web/graph/ui";
import Link from "next/link";

type Search = Promise<Record<string, string | string[] | undefined>>;
const PAGE_SIZE = 24;

/** Indexable live roles in school order, then name. Thin roles are left out of the list (their pages are noindex). */
function listing() {
  const g = getGraph();
  const live = new Set(liveKeys("career"));
  return [...g.roles.keys()]
    .filter((id) => live.has(id))
    .flatMap((id) => { const v = roleView(g, id); return v && v.verdict === "ok" ? [v] : []; })
    .sort((a, b) => Object.keys(SCHOOL_NAMES).indexOf(a.role.school) - Object.keys(SCHOOL_NAMES).indexOf(b.role.school) || a.role.name.localeCompare(b.role.name));
}

export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const all = listing();
  const page = paginate(all, parsePage((await searchParams).page), PAGE_SIZE);
  const schools = new Set(all.map((v) => v.role.school)).size;
  const base = `${all.length} career roles across ${schools} ${schools === 1 ? "school" : "schools"}, each with the skills it asks for, the evidence level that counts and the courses that teach them. An authored Providia framework, not hiring data.`;
  return graphMetadata(
    { title: page.page > 1 ? `Career roles and the skills they need, page ${page.page}` : "Career roles and the skills they need", description: base },
    page.page > 1 ? `/careers?page=${page.page}` : "/careers",
    all.length ? "ok" : "noindex",
  );
}

export default async function CareersIndex({ searchParams }: { searchParams: Search }) {
  const all = listing();
  if (!all.length) notFound();
  const page = paginate(all, parsePage((await searchParams).page), PAGE_SIZE);
  const groups = new Map<string, RoleView[]>();
  for (const v of page.items) groups.set(v.role.school, [...(groups.get(v.role.school) ?? []), v]);
  const path = page.page > 1 ? `/careers?page=${page.page}` : "/careers";

  return (
    <GraphShell crumbs={[{ name: "Careers", path }]}>
      <JsonLdScript data={collectionLd("Career roles on Providia", path, page.items.map((v) => ({ name: v.role.name, path: `/careers/${v.role.id}` })), page.total, page.from)} />
      <PageHeader
        eyebrow="Career roles"
        title="Career roles and the skills each one asks for"
        lede="Every role lists the skills it uses, how much each matters, the evidence level that counts as meeting it and the courses that teach it. The framework is written by Providia from professional practice. It is not built from employer postings or salary data."
      >
        <ol aria-label="How to use the career guide" className="mt-2 grid gap-2 sm:grid-cols-3" data-testid="expressive-career-route">
          {[["Choose a role", "Start with work you want to explore."], ["Check the evidence", "See which skills matter and what counts as proof."], ["Practise a skill", "Find a course or project you can use to build evidence."]].map(([title, description], i) => (
            <li key={title} className="flex min-w-0 gap-3 rounded-md border border-line bg-surface p-3">
              <span className="inline-grid size-8 shrink-0 place-items-center rounded-full bg-gold-soft text-sm font-bold text-gold" aria-hidden="true">{i + 1}</span>
              <span><strong className="block text-sm text-ink">{title}</strong><span className="mt-1 block text-sm leading-5 text-ink-2">{description}</span></span>
            </li>
          ))}
        </ol>
      </PageHeader>
      <p className="mb-4 text-[14px] text-ink-3" role="status">Showing {page.from} to {page.to} of {page.total} roles</p>
      <div className="flex flex-col gap-10">
        {[...groups.entries()].map(([school, roles]) => (
          <section key={school} aria-labelledby={`school-${school}`}>
            <h2 id={`school-${school}`} className="mb-4 text-[23px] font-[700] leading-[30px] tracking-[-0.02em] text-ink">{schoolName(school)}</h2>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {roles.map((v) => (
                <Card
                  key={v.role.id}
                  href={`/careers/${v.role.id}`}
                  title={v.role.name}
                  eyebrow={v.role.family}
                  summary={v.role.summary}
                  facts={`${v.rows.length} skills (${v.counts.core} core) · ${v.publishedCourses.length} published ${v.publishedCourses.length === 1 ? "course" : "courses"}`}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
      <Pager base="/careers" page={page.page} pages={page.pages} label="Career role pages" />
      {(liveKeys("skill").length > 0 || liveKeys("path").length > 0) && (
        <p className="mt-10 max-w-3xl text-[15px] leading-6 text-ink-2">
          Also browse{liveKeys("skill").length > 0 && <> the <Link className={linkClass} href="/skills" prefetch={false}>skills</Link></>}
          {liveKeys("skill").length > 0 && liveKeys("path").length > 0 && " and"}
          {liveKeys("path").length > 0 && <> the <Link className={linkClass} href="/learn/paths" prefetch={false}>learning paths</Link></>}.
        </p>
      )}
    </GraphShell>
  );
}
