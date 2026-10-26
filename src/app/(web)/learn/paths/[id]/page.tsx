import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Chip } from "@/components/learn/ui";
import { levelLabel } from "@/domain/career/evidence";
import type { Level } from "@/domain/career/types";
import { getGraph, hrefFor, liveEntity, liveKeys } from "@/components/web/graph/load";
import { pathMeta, pathView, relatedOpportunities, schoolName } from "@/components/web/graph/model";
import { entityJsonLd, graphMetadata } from "@/components/web/graph/seo";
import { Empty, EntityLink, EvidenceLevels, GraphShell, PageHeader, PlainList, Provenance, RelatedNav, Section, fmtDate, linkClass } from "@/components/web/graph/ui";

type Props = { params: Promise<{ id: string }> };

export function generateStaticParams() {
  return liveKeys("path").map((id) => ({ id }));
}

function resolve(id: string) {
  const live = liveEntity("path", id);
  const view = live ? pathView(getGraph(), id) : null;
  if (!live || !view || view.verdict === "missing") return null;
  return { ...live, view };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = resolve((await params).id);
  if (!r) return { title: "Learning path not found", robots: { index: false } };
  return graphMetadata(pathMeta(r.view), r.entity.canonicalPath, r.view.verdict);
}

const STATUS: Record<string, { label: string; tone: "accent" | "neutral" | "warning" }> = {
  published: { label: "Published course", tone: "accent" },
  planned: { label: "Planned, not yet published", tone: "warning" },
  unlisted: { label: "Not in the curriculum plan", tone: "warning" },
};

export default async function PathPage({ params }: Props) {
  const r = resolve((await params).id);
  if (!r) notFound();
  const { entity, index, view } = r;
  const g = getGraph();
  const { path } = view;
  const opportunities = relatedOpportunities(index, path.school);
  const crumbs = [{ name: "Learn", path: "/learn" }, { name: "Learning paths", path: "/learn/paths" }, { name: path.title, path: entity.canonicalPath }];
  const h = view.hours;
  const levelsUsed = [...new Set(view.steps.flatMap((s) => s.skills.map((x) => x.upTo)))] as Level[];

  return (
    <GraphShell crumbs={crumbs} entityLd={entityJsonLd(entity, index)}>
      <article>
        <PageHeader eyebrow={`Learning path · ${schoolName(path.school)}`} title={path.title} lede={path.summary}>
          <p className="text-[15px] text-ink-3">
            {view.steps.length} steps ({view.steps.filter((s) => s.optional).length} optional) · {view.published} of {view.steps.length} courses published ·{" "}
            {h.core > 0 ? `${h.unknownSteps || h.plannedSteps ? "about " : ""}${h.core} hours of core study` : "hours not stated"}
          </p>
        </PageHeader>

        <Section
          id="steps"
          title="Steps in order"
          intro={
            <p>
              Take the steps in this order. Steps marked optional are branches you can skip. A course in the plan that is not published yet is shown without a link, so there is nothing to open until it is.
              {h.core > 0 && <> Total estimated time for the core steps: {h.core} hours{h.plannedSteps ? `, counting planned estimates for ${h.plannedSteps} step${h.plannedSteps === 1 ? "" : "s"} not yet published` : ""}{h.unknownSteps ? `; ${h.unknownSteps} step${h.unknownSteps === 1 ? " has" : "s have"} no estimate, so the real total is higher` : ""}. With optional steps: {h.withOptional} hours.</>}
            </p>
          }
        >
          <ol className="flex flex-col gap-3">
            {view.steps.map((s) => (
              <li key={`${s.position}-${s.slug}`} className="rounded-lg bg-surface p-5 shadow-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13px] font-semibold text-ink-3">Step {s.position}</span>
                  <Chip tone={STATUS[s.status].tone}>{STATUS[s.status].label}</Chip>
                  {s.optional && <Chip>Optional branch</Chip>}
                  {s.level && <Chip>{s.level.charAt(0).toUpperCase() + s.level.slice(1)}</Chip>}
                </div>
                <h3 className="mt-2 text-[19px] font-[680] leading-[1.25] text-ink"><EntityLink href={hrefFor(index, g, "course", s.slug)}>{s.title}</EntityLink></h3>
                {s.summary && <p className="mt-1 max-w-3xl text-[15px] leading-[22px] text-ink-2">{s.summary}</p>}
                <p className="mt-2 text-[14px] text-ink-3">
                  {s.hours !== null ? `${s.hoursBasis === "plan" ? "Planned estimate: about" : "About"} ${s.hours} hours` : "Time not estimated"}
                  {s.lastReviewed && <> · reviewed <time dateTime={s.lastReviewed}>{fmtDate(s.lastReviewed)}</time></>}
                </p>
                {s.skills.length > 0 && (
                  <p className="mt-2 text-[14px] leading-[21px] text-ink-2">
                    Skills: {s.skills.map((x, i) => <span key={x.skill.id}>{i > 0 && ", "}<EntityLink href={hrefFor(index, g, "skill", x.skill.id)}>{x.skill.name}</EntityLink> (up to {levelLabel(x.upTo)})</span>)}
                  </p>
                )}
                {s.milestone && <p className="mt-3 rounded-md bg-accent-soft px-3 py-2 text-[14px] font-semibold text-accent-soft-ink">Milestone: {s.milestone}</p>}
              </li>
            ))}
          </ol>
        </Section>

        {view.outsidePrerequisites.length > 0 && (
          <Section id="prerequisites" title="Before you start" intro={<p>The curriculum plan lists these courses as prerequisites of steps here, and they are not steps of this path.</p>}>
            <PlainList>
              {view.outsidePrerequisites.map((p) => <li key={p.slug}><EntityLink href={hrefFor(index, g, "course", p.slug)}>{p.title}</EntityLink>{!p.published && <span className="text-ink-3"> · planned, not yet published</span>}</li>)}
            </PlainList>
          </Section>
        )}

        <Section id="skills" title="Skills this path builds">
          {view.skillsGained.length ? <PlainList>{view.skillsGained.map((s) => <li key={s.id}><EntityLink href={hrefFor(index, g, "skill", s.id)}>{s.name}</EntityLink></li>)}</PlainList> : <Empty>No framework skill is recorded for this path.</Empty>}
        </Section>

        <Section id="proof" title="Proof this path generates" intro={<p>What you can show at the end. Each item counts as evidence only when it is accepted by Providia&rsquo;s own checks or a reviewer; finishing a course is not an outside credential.</p>}>
          <PlainList>{path.proofGenerated.map((p) => <li key={p} className="list-disc ml-5">{p}</li>)}</PlainList>
        </Section>

        <Section id="roles" title="Roles this path maps to" intro={<p>The path covers skills these roles use. It does not promise that anyone will be hired for them.</p>}>
          {view.roles.length ? <PlainList>{view.roles.map((x) => <li key={x.id}><EntityLink href={hrefFor(index, g, "career", x.id)}>{x.name}</EntityLink><span className="block text-[15px] text-ink-3">{x.summary}</span></li>)}</PlainList> : <Empty>No role is mapped.</Empty>}
        </Section>

        <EvidenceLevels highlight={levelsUsed} />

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
        <Provenance entity={entity} extra={<p>Hours come from each course&rsquo;s own estimate where it is published and from the curriculum plan where it is not. Course review dates are shown on each step.</p>} />
      </article>
    </GraphShell>
  );
}
