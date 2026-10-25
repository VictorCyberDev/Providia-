import Link from "next/link";
import type { RoleGroup } from "@/lib/career/framework";
import { Chip } from "./ui";

/** Roles grouped by school with the framework's honest description. Each card opens the role's requirements, where the goal is set. */
export function RoleChooser({ groups, chosen = new Set<string>(), headingLevel = 2 }: { groups: RoleGroup[]; chosen?: Set<string>; headingLevel?: 2 | 3 }) {
  const H = `h${headingLevel}` as "h2" | "h3";
  return (
    <div className="flex flex-col gap-10">
      {groups.map((g) => (
        <section key={g.vertical} aria-labelledby={`school-${g.vertical}`} className="flex flex-col gap-4">
          <div>
            <H id={`school-${g.vertical}`} className="text-[22px] font-bold tracking-[-0.02em] text-ink">{g.schoolName}</H>
            <p className="mt-1 max-w-3xl text-[14px] leading-[22px] text-ink-3">{g.basis} Framework version {g.frameworkVersion}, reviewed {g.reviewedOn}.</p>
          </div>
          <ul className="grid gap-4 md:grid-cols-2">
            {g.roles.map((r) => (
              <li key={r.id} className="list-none">
                <article className="relative flex h-full flex-col gap-2.5 rounded-lg bg-surface p-5 shadow-1 ring-1 ring-transparent transition-shadow focus-within:ring-accent hover:ring-line">
                  <p className="flex flex-wrap items-center gap-1.5">
                    <Chip>{r.family}</Chip>
                    {chosen.has(r.id) && <Chip tone="accent">Your goal</Chip>}
                  </p>
                  <h3 className="text-[19px] font-[680] leading-[1.25] tracking-[-0.015em] text-ink">
                    <Link href={`/app/career/roles/${r.id}`} className="outline-offset-4 after:absolute after:inset-0 hover:underline">{r.name}</Link>
                  </h3>
                  <p className="text-[15px] leading-[22px] text-ink-2">{r.summary}</p>
                  <p className="mt-auto pt-1 text-[13px] text-ink-3">{r.requirementCount} requirements, {r.coreCount} core</p>
                </article>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
