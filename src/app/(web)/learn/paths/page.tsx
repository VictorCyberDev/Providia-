import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getGraph, liveKeys } from "@/components/web/graph/load";
import { paginate, parsePage, pathView, schoolName, type PathView } from "@/components/web/graph/model";
import { graphMetadata } from "@/components/web/graph/seo";
import { Card, Pager, collectionLd } from "@/components/web/graph/lists";
import { GraphShell, JsonLdScript, PageHeader } from "@/components/web/graph/ui";

type Search = Promise<Record<string, string | string[] | undefined>>;
const PAGE_SIZE = 12;

function listing() {
  const g = getGraph();
  const live = new Set(liveKeys("path"));
  const order = ["ai", "sw", "lead", "career"];
  return [...g.paths.keys()]
    .filter((id) => live.has(id))
    .flatMap((id) => { const v = pathView(g, id); return v && v.verdict === "ok" ? [v] : []; })
    .sort((a, b) => order.indexOf(a.path.school) - order.indexOf(b.path.school) || a.path.title.localeCompare(b.path.title));
}

export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const all = listing();
  const page = paginate(all, parsePage((await searchParams).page), PAGE_SIZE);
  return graphMetadata(
    {
      title: page.page > 1 ? `Learning paths by role, page ${page.page}` : "Learning paths by role",
      description: `${all.length} ordered learning paths. Each lists its steps, milestones, skills built, the proof it generates, the roles it maps to and total estimated hours, and says which courses are published.`,
    },
    page.page > 1 ? `/learn/paths?page=${page.page}` : "/learn/paths",
    all.length ? "ok" : "noindex",
  );
}

export default async function PathsIndex({ searchParams }: { searchParams: Search }) {
  const all = listing();
  if (!all.length) notFound();
  const page = paginate(all, parsePage((await searchParams).page), PAGE_SIZE);
  const path = page.page > 1 ? `/learn/paths?page=${page.page}` : "/learn/paths";
  const groups = new Map<string, PathView[]>();
  for (const v of page.items) groups.set(v.path.school, [...(groups.get(v.path.school) ?? []), v]);

  return (
    <GraphShell crumbs={[{ name: "Learn", path: "/learn" }, { name: "Learning paths", path }]}>
      <JsonLdScript data={collectionLd("Providia learning paths", path, page.items.map((v) => ({ name: v.path.title, path: `/learn/paths/${v.path.id}` })), page.total, page.from)} />
      <PageHeader
        eyebrow="Learning paths"
        title="Learning paths, in order, mapped to roles"
        lede="A path is an ordered set of courses with optional branches and milestones, mapped to the roles it supports. Each path says plainly which of its courses are published and which are still planned."
      />
      <p className="mb-4 text-[14px] text-ink-3" role="status">Showing {page.from} to {page.to} of {page.total} paths</p>
      <div className="flex flex-col gap-10">
        {[...groups.entries()].map(([school, paths]) => (
          <section key={school} aria-labelledby={`school-${school}`}>
            <h2 id={`school-${school}`} className="mb-4 text-[23px] font-[700] leading-[30px] tracking-[-0.02em] text-ink">{schoolName(school)}</h2>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {paths.map((v) => (
                <Card
                  key={v.path.id}
                  href={`/learn/paths/${v.path.id}`}
                  title={v.path.title}
                  summary={v.path.summary}
                  facts={`${v.steps.length} steps · ${v.published} published · ${v.hours.core > 0 ? `${v.hours.plannedSteps || v.hours.unknownSteps ? "about " : ""}${v.hours.core} h core` : "hours not stated"}`}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
      <Pager base="/learn/paths" page={page.page} pages={page.pages} label="Learning path pages" />
    </GraphShell>
  );
}
