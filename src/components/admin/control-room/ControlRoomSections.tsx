import { Suspense } from "react";
import { SECTION_DEFS, SECTION_IDS, loadSection, type LoaderDeps, type SectionId } from "@/lib/control-room/loader";
import { SectionPanel, SectionSkeleton } from "./SectionPanel";

/** One section, loaded on its own. Awaiting here (inside Suspense) means a slow query only delays this section. */
async function LoadedSection({ id, deps }: { id: SectionId; deps: LoaderDeps }) {
  const view = await loadSection(id, deps);
  return <SectionPanel view={view} />;
}

/** The expanded Control Room: nine sections, each streamed independently behind its own Suspense boundary. */
export function ControlRoomSections({ deps }: { deps: LoaderDeps }) {
  return (
    <div className="flex flex-col gap-6">
      <SectionNav />
      {SECTION_IDS.map((id) => (
        <Suspense key={id} fallback={<SectionSkeleton id={id} title={SECTION_DEFS[id].title} />}>
          <LoadedSection id={id} deps={deps} />
        </Suspense>
      ))}
    </div>
  );
}

export function SectionNav() {
  return (
    <nav aria-label="Control Room sections" className="rounded-lg bg-surface p-4 shadow-1">
      <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">Jump to a section</p>
      <ul className="flex flex-wrap gap-2">
        {SECTION_IDS.map((id) => (
          <li key={id}>
            <a href={`#${id}`} className="inline-flex h-9 items-center rounded-sm bg-surface-2 px-3 text-[13px] font-semibold text-ink-2 hover:bg-surface-3">{SECTION_DEFS[id].title}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Shown instead of the sections when the live database is not reachable from this server. No numbers are rendered. */
export function SectionsNotice({ kind }: { kind: "offline" | "unauthenticated" | "forbidden" }) {
  const text =
    kind === "offline"
      ? "The nine sections below read live tables. They appear once Providia is connected to Supabase; nothing is estimated in the meantime."
      : kind === "unauthenticated"
        ? "Sign in with an administrator account to see the expanded sections."
        : "This account is not an administrator, so the expanded sections are not shown.";
  return (
    <section aria-label="Expanded sections" className="rounded-md bg-surface-2 px-4 py-3 text-[14px] text-ink-3">
      <p>{text}</p>
    </section>
  );
}
