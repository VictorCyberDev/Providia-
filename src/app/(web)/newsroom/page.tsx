import type { Metadata } from "next";
import Link from "next/link";
import { displayDate } from "@/domain/authority/facts";
import { FRANCHISE_INFO, type Franchise } from "@/domain/today/types";
import { listItems } from "@/lib/today/public";

export const revalidate = 900;
export const metadata: Metadata = {
  title: "Providia Newsroom: Opportunity Updates & Deadlines",
  description: "Newly checked opportunities, recorded changes and closing deadlines, each linked to its official source.",
  alternates: { canonical: "/newsroom", types: { "application/atom+xml": "/newsroom/feed.xml" } },
};

export default async function NewsroomIndex() {
  const items = await listItems(80);
  const groups = new Map<string, typeof items>();
  for (const i of items) groups.set(i.franchise, [...(groups.get(i.franchise) ?? []), i]);
  return (
    <div className="mx-auto max-w-[760px] px-5 pb-16 pt-6 lg:pt-14">
      <header className="mb-8 flex flex-col gap-3">
        <h1 className="text-[32px] font-[740] leading-[38px] tracking-[-0.03em] lg:text-[44px] lg:leading-[50px]">Newsroom</h1>
        <p className="text-[18px] leading-[27px] text-ink-2">Every item cites the official page it was recorded from and says when it was checked. If nothing happened, there is nothing here.</p>
        <p className="text-[15px] text-ink-3"><Link href="/today" className="text-accent-soft-ink underline underline-offset-2">Providia Today</Link> · <Link href="/newsroom/feed.xml" className="text-accent-soft-ink underline underline-offset-2">Atom feed</Link></p>
      </header>
      {items.length === 0 ? (
        <p className="rounded-lg bg-surface p-5 text-[16px] leading-[24px] text-ink-2 shadow-1">No newsroom items have been published yet. They appear here after the daily compile, only when there is something checked to say.</p>
      ) : (
        <div className="flex flex-col gap-10">
          {[...groups.entries()].map(([f, list]) => (
            <section key={f} aria-labelledby={`g-${f}`} className="flex flex-col gap-3">
              <h2 id={`g-${f}`} className="text-[22px] font-bold leading-[28px] tracking-[-0.02em]">{FRANCHISE_INFO[f as Franchise]?.title ?? f}</h2>
              <ul className="flex flex-col gap-3">
                {list.map((i) => (
                  <li key={i.slug} className="rounded-lg bg-surface p-4 shadow-1">
                    <Link href={`/newsroom/${i.slug}`} className="text-[17px] font-semibold leading-[24px] text-ink hover:underline">{i.title}</Link>
                    <p className="mt-1 text-[15px] leading-[22px] text-ink-2">{i.summary}</p>
                    <p className="mt-1 text-[13px] text-ink-3">{i.updatedOn ? `Facts last recorded ${displayDate(i.updatedOn)}` : "No fact date recorded"}</p>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
