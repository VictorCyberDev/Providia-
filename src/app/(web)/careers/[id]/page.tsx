import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { levelLabel } from "@/domain/career/evidence";
import type { Level } from "@/domain/career/types";
import { getGraph, hrefFor, liveEntity, liveKeys } from "@/components/web/graph/load";
import { relatedOpportunities, roleMeta, roleView, schoolName } from "@/components/web/graph/model";
import { entityJsonLd, graphMetadata } from "@/components/web/graph/seo";
import { DataTable, Empty, EntityLink, EvidenceLevels, GraphShell, ImportanceChip, LevelChip, PageHeader, PlainList, Provenance, RelatedNav, Section, fmtDate, linkClass } from "@/components/web/graph/ui";
import Link from "next/link";

type Props = { params: Promise<{ id: string }> };

export function generateStaticParams() {
  return liveKeys("career").map((id) => ({ id }));
}

function resolve(id: string) {
  const live = liveEntity("career", id);
  const view = live ? roleView(getGraph(), id) : null;
  if (!live || !view || view.verdict === "missing") return null;
  return { ...live, view };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = resolve((await params).id);
  if (!r) return { title: "Role not found", robots: { index: false } };
  return graphMetadata(roleMeta(r.view), r.entity.canonicalPath, r.view.verdict);
}

export default async function RolePage({ params }: Props) {
  const r = resolve((await params).id);
  if (!r) notFound();
  const { entity, index, view } = r;
  const g = getGraph();
  const { role } = view;
  const targets = [...new Set(view.rows.map((x) => x.requirement.target))] as Level[];
  const targetCount = (l: Level) => view.rows.filter((x) => x.requirement.target === l).length;
  const opportunities = relatedOpportunities(index, role.school);
  const crumbs = [{ name: "Careers", path: "/careers" }, { name: role.name, path: entity.canonicalPath }];

  return (
    <GraphShell crumbs={crumbs} entityLd={entityJsonLd(entity, index)}>
      <article>
        <PageHeader eyebrow={`Career role · ${role.family} · ${schoolName(role.school)}`} title={role.name} lede={role.summary}>
          <p className="text-[15px] text-ink-3">
            {view.rows.length} skills ({view.counts.core} core, {view.counts.important} important, {view.counts.supporting} supporting) ·{" "}
            {view.publishedCourses.length} published {view.publishedCourses.length === 1 ? "course" : "courses"} · {view.paths.length} learning {view.paths.length === 1 ? "path" : "paths"}
          </p>
        </PageHeader>

        <Section
          id="requirements"
          title="What this role asks for"
          intro={<p>Each row is a skill the role uses, how much it matters, the evidence level a learner needs before it counts as met, and why. The target is a Providia standard for this role, not an employer requirement.</p>}
        >
          <DataTable caption={`Skill requirements for ${role.name}`} label={`${role.name} requirements`} head={["Skill", "Importance", "Target level", "Why the role needs it", "Courses that teach it"]}>
            {view.rows.map((row) => (
              <tr key={row.skill.id}>
                <th scope="row" className="min-w-[150px] text-left font-normal">
                  <EntityLink href={hrefFor(index, g, "skill", row.skill.id)}>{row.skill.name}</EntityLink>
                  {row.competency && <span className="mt-1 block text-[13px] text-ink-3">{row.competency.name}</span>}
                </th>
                <td><ImportanceChip value={row.requirement.importance} /></td>
                <td><LevelChip level={row.requirement.target} /></td>
                <td className="min-w-[220px]">{row.requirement.why}</td>
                <td className="min-w-[200px]">
                  {row.courses.length ? (
                    <ul className="flex flex-col gap-2">
                      {row.courses.map((c) => (
                        <li key={c.course.slug}>
                          <EntityLink href={hrefFor(index, g, "course", c.course.slug)}>{c.course.title}</EntityLink>
                          <span className="block text-[13px] text-ink-3">
                            Takes this skill up to {levelLabel(c.upTo)}; {c.reachesTarget ? "reaches the target" : `below the ${levelLabel(row.requirement.target)} target`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className="text-ink-3">No published course yet{row.planned.length ? `; ${row.planned.length} planned` : ""}</span>
                  )}
                </td>
              </tr>
            ))}
          </DataTable>
        </Section>

        {view.competencies.length > 0 && (
          <Section id="competencies" title="Competencies involved" intro={<p>These skills sit in {view.competencies.length} competency {view.competencies.length === 1 ? "area" : "areas"}.</p>}>
            <PlainList>
              {view.competencies.map((c) => (
                <li key={c.id}>
                  <EntityLink href={hrefFor(index, g, "competency", c.id)}>{c.name}</EntityLink>
                  <span className="block text-[15px] text-ink-3">{c.summary}</span>
                </li>
              ))}
            </PlainList>
          </Section>
        )}

        <Section id="paths" title="Learning paths for this role">
          {view.paths.length ? (
            <PlainList>
              {view.paths.map((p) => (
                <li key={p.id}>
                  <EntityLink href={hrefFor(index, g, "path", p.id)}>{p.title}</EntityLink>
                  <span className="block text-[15px] text-ink-3">{p.steps.length} steps · {p.steps.filter((s) => g.authored.has(s.course)).length} of them published</span>
                </li>
              ))}
            </PlainList>
          ) : (
            <Empty>No Providia learning path is mapped to this role yet.</Empty>
          )}
        </Section>

        <Section
          id="proof"
          title="Projects, simulations and assessments"
          intro={<p>Work Providia can judge for the skills above. Each is done inside a Providia account, and only an accepted result becomes evidence.</p>}
        >
          {view.tasks.length ? (
            <DataTable caption={`Practice and proof tasks that cover skills for ${role.name}`} label="Tasks table" head={["Type", "Title", "Covers", "Effort"]}>
              {view.tasks.map((t) => (
                <tr key={`${t.kind}-${t.id}`}>
                  <th scope="row" className="whitespace-nowrap text-left font-semibold capitalize text-ink">{t.kind}</th>
                  <td className="min-w-[220px]">{t.title}{t.summary && <span className="mt-1 block text-[14px] text-ink-3">{t.summary}</span>}</td>
                  <td className="min-w-[160px]">{t.skills.flatMap((s) => (g.skills.get(s) ? [g.skills.get(s)!] : [])).map((s) => <span key={s.id} className="block">{s.name}</span>)}</td>
                  <td className="whitespace-nowrap">{t.effort ?? "Not stated"}</td>
                </tr>
              ))}
            </DataTable>
          ) : (
            <Empty>No project, simulation or assessment covers this role&rsquo;s skills yet, so Providia cannot currently establish anything above course-level evidence for it.</Empty>
          )}
        </Section>

        <EvidenceLevels
          highlight={targets}
          intro={
            <>
              <p>
                This role expects {targets.map((l) => `${targetCount(l)} skill${targetCount(l) === 1 ? "" : "s"} at ${levelLabel(l)}`).join(", ")}. A skill counts as met only when valid evidence reaches its target.
                Targets never exceed what Providia can verify itself; outside validation is a separate step.
              </p>
            </>
          }
        />

        {view.plannedOnly.length > 0 && (
          <Section id="planned" title="Planned courses, not yet published" intro={<p>These courses are in Providia&rsquo;s curriculum plan for skills this role uses. They are not available to take yet, so they are not linked.</p>}>
            <PlainList>
              {view.plannedOnly.slice(0, 12).map((p) => <li key={p.slug}>{p.title}<span className="text-ink-3"> · {p.cluster}</span></li>)}
            </PlainList>
            {view.plannedOnly.length > 12 && <p className="text-[14px] text-ink-3">And {view.plannedOnly.length - 12} more in the plan.</p>}
          </Section>
        )}

        {opportunities.length > 0 && (
          <Section
            id="opportunities"
            title="Open opportunities related by field"
            intro={<p>Related by field only: these listings are in a broad field close to this role. That is not a match, an eligibility check or a statement that they require this role. Open each listing to read its official requirements.</p>}
          >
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
        <Provenance
          entity={entity}
          extra={<p>The requirements above are written by Providia. They are not taken from employer job postings, salary data or hiring outcomes, and they say nothing about how many jobs exist, what they pay, or whether a learner will be hired.</p>}
        />
      </article>
    </GraphShell>
  );
}
