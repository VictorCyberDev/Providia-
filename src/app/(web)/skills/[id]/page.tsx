import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { levelLabel } from "@/domain/career/evidence";
import type { Level } from "@/domain/career/types";
import { getGraph, hrefFor, liveEntity, liveKeys } from "@/components/web/graph/load";
import { relatedOpportunities, schoolName, skillMeta, skillView } from "@/components/web/graph/model";
import { entityJsonLd, graphMetadata } from "@/components/web/graph/seo";
import { DataTable, Empty, EntityLink, EvidenceLevels, GraphShell, ImportanceChip, LevelChip, PageHeader, PlainList, Provenance, RelatedNav, Section, fmtDate, linkClass } from "@/components/web/graph/ui";
import Link from "next/link";

type Props = { params: Promise<{ id: string }> };

export function generateStaticParams() {
  return liveKeys("skill").map((id) => ({ id }));
}

function resolve(id: string) {
  const live = liveEntity("skill", id);
  const view = live ? skillView(getGraph(), id) : null;
  if (!live || !view || view.verdict === "missing") return null;
  return { ...live, view };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = resolve((await params).id);
  if (!r) return { title: "Skill not found", robots: { index: false } };
  return graphMetadata(skillMeta(r.view), r.entity.canonicalPath, r.view.verdict);
}

export default async function SkillPage({ params }: Props) {
  const r = resolve((await params).id);
  if (!r) notFound();
  const { entity, index, view } = r;
  const g = getGraph();
  const { skill } = view;
  const used = [...new Set<Level>([...view.roles.map((x) => x.target), ...view.courses.map((c) => c.upTo)])];
  const opportunities = relatedOpportunities(index, skill.school);
  const crumbs = [
    { name: "Skills", path: "/skills" },
    ...(view.competency ? [{ name: view.competency.name, path: `/skills/competencies/${view.competency.id}` }] : []),
    { name: skill.name, path: entity.canonicalPath },
  ];

  return (
    <GraphShell crumbs={crumbs} entityLd={entityJsonLd(entity, index)}>
      <article>
        <PageHeader eyebrow={`Skill · ${schoolName(skill.school)}${view.competency ? ` · ${view.competency.name}` : ""}`} title={skill.name} lede={skill.summary}>
          <p className="text-[15px] text-ink-3">
            Skill id <code className="rounded bg-surface-2 px-1.5 py-0.5 text-[14px] text-ink-2">{skill.id}</code> · used by {view.roles.length} {view.roles.length === 1 ? "role" : "roles"} · {view.courses.length} published {view.courses.length === 1 ? "course" : "courses"}
          </p>
        </PageHeader>

        {view.competency && (
          <Section id="competency" title="Competency">
            <p className="max-w-3xl text-[16px] leading-[25px] text-ink-2">
              Part of <EntityLink href={hrefFor(index, g, "competency", view.competency.id)}>{view.competency.name}</EntityLink>. {view.competency.summary}
            </p>
          </Section>
        )}

        <Section id="prerequisites" title="Build this first, and what it unlocks" intro={<p>Prerequisites are skills that should be reasonably practised before this one is taught or expected. Dependents are the skills that list this one as a prerequisite.</p>}>
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <h3 className="text-[17px] font-[680] text-ink">Prerequisites</h3>
              {view.prerequisites.length ? (
                <PlainList>{view.prerequisites.map((s) => <li key={s.id} className="mt-2"><EntityLink href={hrefFor(index, g, "skill", s.id)}>{s.name}</EntityLink></li>)}</PlainList>
              ) : <p className="mt-2 text-[15px] text-ink-2">None. This is a starting point.</p>}
            </div>
            <div>
              <h3 className="text-[17px] font-[680] text-ink">Skills that build on this</h3>
              {view.dependents.length ? (
                <PlainList>{view.dependents.map((s) => <li key={s.id} className="mt-2"><EntityLink href={hrefFor(index, g, "skill", s.id)}>{s.name}</EntityLink></li>)}</PlainList>
              ) : <p className="mt-2 text-[15px] text-ink-2">No other skill in the framework lists this as a prerequisite.</p>}
            </div>
          </div>
          {view.related.length > 0 && (
            <div className="mt-2">
              <h3 className="text-[17px] font-[680] text-ink">Related skills</h3>
              <PlainList>{view.related.map((s) => <li key={s.id} className="mt-2"><EntityLink href={hrefFor(index, g, "skill", s.id)}>{s.name}</EntityLink></li>)}</PlainList>
            </div>
          )}
        </Section>

        <Section id="courses" title="Courses that teach it">
          {view.courses.length ? (
            <DataTable caption={`Published courses that teach ${skill.name}`} label="Courses table" head={["Course", "Takes the skill up to", "Level of the course", "Estimated time"]}>
              {view.courses.map(({ course, upTo }) => (
                <tr key={course.slug}>
                  <th scope="row" className="min-w-[200px] text-left font-normal"><EntityLink href={hrefFor(index, g, "course", course.slug)}>{course.title}</EntityLink></th>
                  <td><LevelChip level={upTo} /></td>
                  <td className="capitalize">{course.level}</td>
                  <td className="whitespace-nowrap">About {course.estimatedHours} hours</td>
                </tr>
              ))}
            </DataTable>
          ) : (
            <Empty>No published Providia course teaches this skill yet{view.planned.length ? `; ${view.planned.length} ${view.planned.length === 1 ? "course is" : "courses are"} planned` : ""}.</Empty>
          )}
          {view.planned.length > 0 && (
            <div className="mt-2">
              <h3 className="text-[17px] font-[680] text-ink">Planned, not yet published</h3>
              <p className="mt-1 max-w-3xl text-[15px] leading-6 text-ink-2">In the curriculum plan for this skill. Not available to take, so not linked.</p>
              <PlainList>{view.planned.slice(0, 8).map((p) => <li key={p.slug} className="mt-2">{p.title}<span className="text-ink-3"> · {p.cluster}</span></li>)}</PlainList>
            </div>
          )}
        </Section>

        <Section id="roles" title="Roles that require it">
          {view.roles.length ? (
            <DataTable caption={`Roles that require ${skill.name}`} label="Roles table" head={["Role", "Importance", "Target level", "What the role does with it"]}>
              {view.roles.map((x) => (
                <tr key={x.roleId}>
                  <th scope="row" className="min-w-[180px] text-left font-normal"><EntityLink href={hrefFor(index, g, "career", x.roleId)}>{x.roleName}</EntityLink></th>
                  <td><ImportanceChip value={x.importance} /></td>
                  <td><LevelChip level={x.target} /></td>
                  <td className="min-w-[240px]">{x.why}</td>
                </tr>
              ))}
            </DataTable>
          ) : <Empty>No role in the framework requires this skill directly. It appears here as a foundation or related skill.</Empty>}
        </Section>

        <Section id="proof" title="Projects, simulations and assessments">
          {view.tasks.length ? (
            <DataTable caption={`Work that can establish ${skill.name}`} label="Proof tasks table" head={["Type", "Title", "Effort", "Highest level it can establish"]}>
              {view.tasks.map((t) => (
                <tr key={`${t.kind}-${t.id}`}>
                  <th scope="row" className="whitespace-nowrap text-left font-semibold capitalize text-ink">{t.kind}</th>
                  <td className="min-w-[220px]">{t.title}{t.summary && <span className="mt-1 block text-[14px] text-ink-3">{t.summary}</span>}</td>
                  <td className="whitespace-nowrap">{t.effort ?? "Not stated"}</td>
                  <td><LevelChip level={t.kind === "assessment" ? "assessed" : "demonstrated"} /></td>
                </tr>
              ))}
            </DataTable>
          ) : <Empty>No project, simulation or assessment covers this skill yet.</Empty>}
          <p className="max-w-3xl text-[15px] leading-6 text-ink-2">
            {view.establishable
              ? `Highest level Providia's published content can currently establish for this skill: ${levelLabel(view.establishable)}. A learner reaches it only by completing that content and having it accepted.`
              : "Providia has no published content that can establish this skill beyond a learner's own claim, so it cannot currently be proven here."}
          </p>
        </Section>

        {view.paths.length > 0 && (
          <Section id="paths" title="Learning paths that build it">
            <PlainList>{view.paths.map((p) => <li key={p.id}><EntityLink href={hrefFor(index, g, "path", p.id)}>{p.title}</EntityLink></li>)}</PlainList>
          </Section>
        )}

        <EvidenceLevels highlight={used} />

        {opportunities.length > 0 && (
          <Section id="opportunities" title="Open opportunities related by field" intro={<p>Related by field only, not a match or an eligibility check. Read each listing&rsquo;s official requirements.</p>}>
            <PlainList>
              {opportunities.map((o) => (
                <li key={o.href}>
                  <Link href={o.href} prefetch={false} className={linkClass}>{o.title}</Link>
                  <span className="block text-[15px] text-ink-3">{o.organiser ? `${o.organiser} · ` : ""}{o.deadline ? `deadline ${fmtDate(o.deadline)}` : "deadline not recorded"}</span>
                </li>
              ))}
            </PlainList>
          </Section>
        )}

        <RelatedNav entity={entity} />
        <Provenance entity={entity} />
      </article>
    </GraphShell>
  );
}
