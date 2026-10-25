import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getGraph, hrefFor, liveEntity, liveKeys } from "@/components/web/graph/load";
import { competencyMeta, competencyView, schoolName } from "@/components/web/graph/model";
import { entityJsonLd, graphMetadata } from "@/components/web/graph/seo";
import { DataTable, EntityLink, EvidenceLevels, GraphShell, ImportanceChip, PageHeader, PlainList, Provenance, RelatedNav, Section } from "@/components/web/graph/ui";

type Props = { params: Promise<{ id: string }> };

export function generateStaticParams() {
  return liveKeys("competency").map((id) => ({ id }));
}

function resolve(id: string) {
  const live = liveEntity("competency", id);
  const view = live ? competencyView(getGraph(), id) : null;
  if (!live || !view || view.verdict === "missing") return null;
  return { ...live, view };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = resolve((await params).id);
  if (!r) return { title: "Competency not found", robots: { index: false } };
  return graphMetadata(competencyMeta(r.view), r.entity.canonicalPath, r.view.verdict);
}

export default async function CompetencyPage({ params }: Props) {
  const r = resolve((await params).id);
  if (!r) notFound();
  const { entity, index, view } = r;
  const g = getGraph();
  const { competency } = view;
  const crumbs = [{ name: "Skills", path: "/skills" }, { name: competency.name, path: entity.canonicalPath }];

  return (
    <GraphShell crumbs={crumbs} entityLd={entityJsonLd(entity, index)}>
      <article>
        <PageHeader eyebrow={`Competency · ${schoolName(competency.school)}`} title={competency.name} lede={competency.summary}>
          <p className="text-[15px] text-ink-3">{view.skills.length} skills · used by {view.roles.length} {view.roles.length === 1 ? "role" : "roles"} · {view.courses.length} published {view.courses.length === 1 ? "course" : "courses"}</p>
        </PageHeader>

        <Section id="skills" title="Skills in this competency">
          <DataTable caption={`Skills in ${competency.name}`} label="Skills table" head={["Skill", "What it is", "Prerequisites"]}>
            {view.skills.map((s) => (
              <tr key={s.id}>
                <th scope="row" className="min-w-[180px] text-left font-normal"><EntityLink href={hrefFor(index, g, "skill", s.id)}>{s.name}</EntityLink></th>
                <td className="min-w-[260px]">{s.summary}</td>
                <td className="min-w-[160px]">
                  {s.prerequisites.length
                    ? s.prerequisites.flatMap((p) => (g.skills.get(p) ? [g.skills.get(p)!] : [])).map((p) => <span key={p.id} className="block"><EntityLink href={hrefFor(index, g, "skill", p.id)}>{p.name}</EntityLink></span>)
                    : <span className="text-ink-3">None</span>}
                </td>
              </tr>
            ))}
          </DataTable>
        </Section>

        {view.roles.length > 0 && (
          <Section id="roles" title="Roles that use these skills" intro={<p>Importance shows the strongest requirement the role places on any skill here.</p>}>
            <DataTable caption={`Roles that use skills from ${competency.name}`} label="Roles table" head={["Role", "Skills used from this competency", "Strongest importance"]}>
              {view.roles.map((x) => (
                <tr key={x.role.id}>
                  <th scope="row" className="min-w-[200px] text-left font-normal"><EntityLink href={hrefFor(index, g, "career", x.role.id)}>{x.role.name}</EntityLink></th>
                  <td>{x.skillCount}</td>
                  <td><ImportanceChip value={x.strongest} /></td>
                </tr>
              ))}
            </DataTable>
          </Section>
        )}

        {view.courses.length > 0 && (
          <Section id="courses" title="Published courses that teach these skills">
            <PlainList>{view.courses.map((c) => <li key={c.slug}><EntityLink href={hrefFor(index, g, "course", c.slug)}>{c.title}</EntityLink></li>)}</PlainList>
          </Section>
        )}

        <EvidenceLevels />
        <RelatedNav entity={entity} />
        <Provenance entity={entity} />
      </article>
    </GraphShell>
  );
}
