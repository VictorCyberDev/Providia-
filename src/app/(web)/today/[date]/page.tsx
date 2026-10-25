import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/web/JsonLd";
import { webPageLd } from "@/lib/jsonld";
import { getEdition, isIsoDate, listArchive } from "@/lib/today/public";
import { EditionBody } from "../../newsroom/_components/Edition";

export const revalidate = 900;
type Params = { params: Promise<{ date: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { date } = await params;
  if (!isIsoDate(date)) return { title: "Edition not found", robots: { index: false, follow: true } };
  const e = await getEdition(date);
  if (!e) return { title: "Edition not found", robots: { index: false, follow: true } };
  return { title: e.view.title.slice(0, 70), description: e.view.summary.slice(0, 160), alternates: { canonical: `/today/${date}` } };
}

/** An archived edition. Only editions that were compiled and stored on their own day exist; a past day is never rebuilt from today's data. */
export default async function EditionPage({ params }: Params) {
  const { date } = await params;
  if (!isIsoDate(date)) notFound();
  const [edition, archive] = await Promise.all([getEdition(date), listArchive()]);
  if (!edition) notFound();
  return (
    <>
      <JsonLd data={webPageLd({ path: `/today/${date}`, name: edition.view.title, description: edition.view.summary, dateModified: edition.view.updatedOn ?? undefined })} />
      <EditionBody view={edition.view} sections={edition.sections} archive={archive} />
    </>
  );
}
