import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Pager } from "@/components/web/graph/lists";
import { GraphShell, PageHeader, linkClass } from "@/components/web/graph/ui";
import { listProviders, paginateProviders, parsePageParam } from "@/lib/sources/providers";
import { providerIndex } from "@/lib/sources/providers-server";
import { formatDay } from "@/lib/sources/public-provenance";

type Search = Promise<Record<string, string | string[] | undefined>>;

const view = async (searchParams: Search) => {
  const all = listProviders(providerIndex());
  return { all, page: paginateProviders(all, parsePageParam((await searchParams).page)) };
};

export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const { all, page } = await view(searchParams);
  const title = page.page > 1 ? `Organisers on Providia, page ${page.page}` : "Organisers on Providia";
  return {
    title,
    description: `${all.length} organisers named on the official pages of the opportunities Providia lists, with the status of each programme and how reachable its official pages are. Listing an organiser does not imply endorsement.`,
    alternates: { canonical: page.page > 1 ? `/providers?page=${page.page}` : "/providers" },
    robots: all.length ? undefined : { index: false, follow: true },
  };
}

export default async function ProvidersIndex({ searchParams }: { searchParams: Search }) {
  const { all, page } = await view(searchParams);
  const path = page.page > 1 ? `/providers?page=${page.page}` : "/providers";
  return (
    <GraphShell crumbs={[{ name: "Organisers", path }]}>
      <PageHeader
        eyebrow="Organisers"
        title="Organisers behind the opportunities"
        lede="Each organiser is the body named on the official page of a listing. Providia lists their opportunities for information. Appearing here does not mean they partner with, endorse or have been accredited by Providia."
      />
      {all.length ? (
        <>
          <p className="mb-4 text-[14px] text-ink-3" role="status">
            Showing organisers {page.from} to {page.to} of {page.total}
          </p>
          <ul className="m-0 grid gap-3 p-0 sm:grid-cols-2">
            {page.items.map((p) => (
              <li key={p.slug} className="list-none">
                <article className="flex h-full flex-col gap-1 rounded-lg bg-surface p-5 shadow-1">
                  <h2 className="text-[18px] font-[680] leading-[1.25] tracking-[-0.015em] text-ink">
                    <Link href={p.path} prefetch={false} className={linkClass}>{p.name}</Link>
                  </h2>
                  <p className="text-[15px] leading-[22px] text-ink-2">
                    {p.programmeCount} verified programmes listed{p.openCount ? `, ${p.openCount} open now` : ""}.
                  </p>
                  <p className="text-[13px] text-ink-3">{p.lastChecked ? `Latest check ${formatDay(p.lastChecked)}` : "Check date not recorded"}</p>
                </article>
              </li>
            ))}
          </ul>
          <Pager base="/providers" page={page.page} pages={page.pages} label="Organiser pages" />
        </>
      ) : (
        <p className="max-w-3xl rounded-lg bg-surface px-4 py-4 text-[15px] leading-6 text-ink-2">
          No organiser profiles currently meet Providia’s publication threshold. Profiles appear here when at least two distinct programmes have passed official-source verification. Existing organiser URLs remain available for corrections and review.
        </p>
      )}
    </GraphShell>
  );
}
