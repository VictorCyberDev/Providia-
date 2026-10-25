import type { Metadata } from "next";
import Link from "next/link";
import { DEMO_TODAY } from "@/data";
import { JsonLd } from "@/components/web/JsonLd";
import { webPageLd } from "@/lib/jsonld";
import { getEdition, listArchive } from "@/lib/today/public";
import { EditionBody } from "../newsroom/_components/Edition";

/** Re-rendered at least every 15 minutes; the edition itself is compiled and stored by the daily cron (/api/cron/authority/compile). */
export const revalidate = 900;

export async function generateMetadata(): Promise<Metadata> {
  const e = await getEdition(DEMO_TODAY);
  return {
    title: "Providia Today",
    description: e?.view.summary.slice(0, 160) ?? "The day's verified opportunities, recorded changes and closing deadlines.",
    alternates: { canonical: "/today", types: { "application/atom+xml": "/newsroom/feed.xml" } },
  };
}

export default async function TodayPage() {
  const [edition, archive] = await Promise.all([getEdition(DEMO_TODAY), listArchive()]);
  if (!edition) {
    return (
      <article className="mx-auto max-w-[760px] px-5 pb-16 pt-6 lg:pt-14">
        <h1 className="text-[30px] font-[740] leading-[36px] tracking-[-0.03em]">Providia Today</h1>
        <p className="mt-3 text-[17px] leading-[26px] text-ink-2">Today&apos;s edition is not available right now. Nothing has been made up in its place. <Link href="/newsroom" className="text-accent-soft-ink underline underline-offset-2">Browse the newsroom</Link>.</p>
      </article>
    );
  }
  return (
    <>
      <JsonLd data={webPageLd({ path: "/today", name: edition.view.title, description: edition.view.summary, dateModified: edition.view.updatedOn ?? undefined })} />
      <EditionBody view={edition.view} sections={edition.sections} archive={archive} />
    </>
  );
}
