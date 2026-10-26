import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getGraph, liveKeys } from "@/components/web/graph/load";
import { competencyView, paginate, parsePage, schoolName, skillView } from "@/components/web/graph/model";
import { graphMetadata } from "@/components/web/graph/seo";
import { Pager, collectionLd } from "@/components/web/graph/lists";
import { GraphShell, JsonLdScript, PageHeader, linkClass } from "@/components/web/graph/ui";

type Search = Promise<Record<string, string | string[] | undefined>>;
const COMPETENCIES_PER_PAGE = 8;

/** Live competencies in school order with their indexable live skills. Competencies with no indexable skill are left out. */
function listing() {
  const g = getGraph();
  const liveSkills = new Set(liveKeys("skill"));
  const liveCompetencies = new Set(liveKeys("competency"));
  const order = ["ai", "sw", "lead", "career"];
  return [...g.competencies.values()]
    .sort((a, b) => order.indexOf(a.school) - order.indexOf(b.school) || a.name.localeCompare(b.name))
    .flatMap((c) => {
      const skills = (competencyView(g, c.id)?.skills ?? []).filter((s) => liveSkills.has(s.id) && skillView(g, s.id)?.verdict === "ok");
      return skills.length ? [{ competency: c, skills, page: liveCompetencies.has(c.id) && (competencyView(g, c.id)?.verdict === "ok") }] : [];
    });
}

export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const groups = listing();
  const page = paginate(groups, parsePage((await searchParams).page), COMPETENCIES_PER_PAGE);
  const skillCount = groups.reduce((n, x) => n + x.skills.length, 0);
  return graphMetadata(
    {
      title: page.page > 1 ? `Skills by competency, page ${page.page}` : "Skills by competency",
      description: `${skillCount} skills in ${groups.length} competencies. Each skill shows its prerequisites, the courses that teach it, the roles that require it and the evidence level that counts. Authored by Providia.`,
    },
    page.page > 1 ? `/skills?page=${page.page}` : "/skills",
    groups.length ? "ok" : "noindex",
  );
}

export default async function SkillsIndex({ searchParams }: { searchParams: Search }) {
  const groups = listing();
  if (!groups.length) notFound();
  const page = paginate(groups, parsePage((await searchParams).page), COMPETENCIES_PER_PAGE);
  const path = page.page > 1 ? `/skills?page=${page.page}` : "/skills";
  const items = page.items.flatMap((x) => x.skills.map((s) => ({ name: s.name, path: `/skills/${s.id}` })));

  return (
    <GraphShell crumbs={[{ name: "Skills", path }]}>
      <JsonLdScript data={collectionLd("Skills on Providia, by competency", path, items, groups.reduce((n, x) => n + x.skills.length, 0), 1)} />
      <PageHeader
        eyebrow="Skills"
        title="Skills, grouped by competency"
        lede="A skill is one thing a learner can be shown to do. Each page links to the skills it builds on, the courses that teach it, the roles that require it and what counts as evidence. The framework is authored by Providia, not derived from job postings."
      />
      <p className="mb-4 text-[14px] text-ink-3" role="status">Showing competencies {page.from} to {page.to} of {page.total}</p>
      <div className="flex flex-col gap-10">
        {page.items.map(({ competency, skills, page: hasPage }) => (
          <section key={competency.id} aria-labelledby={`c-${competency.id}`}>
            <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">{schoolName(competency.school)}</p>
            <h2 id={`c-${competency.id}`} className="text-[23px] font-[700] leading-[30px] tracking-[-0.02em] text-ink">
              {hasPage ? <Link href={`/skills/competencies/${competency.id}`} prefetch={false} className="hover:underline">{competency.name}</Link> : competency.name}
            </h2>
            <p className="mt-1 max-w-3xl text-[15px] leading-[22px] text-ink-2">{competency.summary}</p>
            <ul className="mt-4 grid gap-x-8 gap-y-2 sm:grid-cols-2">
              {skills.map((s) => (
                <li key={s.id} className="text-[16px] leading-[24px]">
                  <Link href={`/skills/${s.id}`} prefetch={false} className={linkClass}>{s.name}</Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <Pager base="/skills" page={page.page} pages={page.pages} label="Skill pages" />
      {liveKeys("career").length > 0 && (
        <p className="mt-10 text-[15px] text-ink-2">See which roles use these skills in the <Link className={linkClass} href="/careers" prefetch={false}>career roles</Link>.</p>
      )}
    </GraphShell>
  );
}
