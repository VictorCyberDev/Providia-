import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClipboardList } from "lucide-react";
import { RuntimeHubList } from "@/components/web/RuntimeHubList";
import { countryInName, countrySlug, demonym, hubCountries, isHostedOnlyHub } from "@/components/web/countries";
import { countryName } from "@/data";
import { getRuntimeOpportunities } from "@/data/runtime";
import { runtimeCodeFromSlug, runtimeHubIndexable, runtimeHubListingsFor } from "@/data/runtime-country";
import { USUALLY_NEED } from "@/data/matrix";
import { JsonLd } from "@/components/web/JsonLd";
import { collectionPageLd } from "@/lib/jsonld";

export const dynamic = "force-dynamic";

export function generateStaticParams() {
  return hubCountries().map((c) => ({ country: countrySlug(c) }));
}

export async function generateMetadata({ params }: { params: Promise<{ country: string }> }): Promise<Metadata> {
  const { country } = await params;
  const opportunities = await getRuntimeOpportunities();
  const code = runtimeCodeFromSlug(country, opportunities);
  if (!code) return { title: "Scholarships" };
  const indexable = runtimeHubIndexable(code, opportunities);
  if (isHostedOnlyHub(code)) {
    return {
      title: `Scholarships hosted in ${countryInName(code)}`,
      description: `Open scholarships and funding hosted in ${countryInName(code)}, from universities and programmes based there, checked against official pages, plus what applicants usually need.`,
      alternates: { canonical: `/scholarships/${country}` },
      ...(indexable ? {} : { robots: { index: false, follow: true } }),
    };
  }
  return {
    title: code === "NG" ? "Scholarships for Nigerian Students: Eligibility & Deadlines" : `Scholarships in ${countryInName(code)} and for ${demonym(code)} Students`,
    description: `Open scholarships in ${countryInName(code)} and awards that accept ${demonym(code)} applicants, checked against official sources, plus what applicants usually need.`,
    alternates: { canonical: `/scholarships/${country}` },
    ...(indexable ? {} : { robots: { index: false, follow: true } }),
  };
}

/** Country hub backed by the runtime catalogue so validated Supabase rows publish without a rebuild. */
export default async function CountryHub({ params }: { params: Promise<{ country: string }> }) {
  const { country } = await params;
  const opportunities = await getRuntimeOpportunities();
  const code = runtimeCodeFromSlug(country, opportunities);
  if (!code) notFound();

  const hostedOnly = isHostedOnlyHub(code);
  const { own, shared } = runtimeHubListingsFor(code, opportunities);
  const listings = [
    ...own.sort((a, b) => Number(a.country !== code) - Number(b.country !== code) || a.deadline.localeCompare(b.deadline)),
    ...shared.sort((a, b) => a.deadline.localeCompare(b.deadline)).slice(0, 40),
  ];
  const need = USUALLY_NEED[code];
  const name = countryName(code);
  const heading = hostedOnly ? `Scholarships hosted in ${countryInName(code)}` : `Scholarships in ${countryInName(code)}`;

  return (
    <div className="mx-auto max-w-[1200px] px-5 pb-16 pt-6 lg:px-10 lg:pt-12">
      <JsonLd
        data={collectionPageLd({
          path: `/scholarships/${country}`,
          name: heading,
          description: hostedOnly
            ? `Open scholarships and funding hosted in ${countryInName(code)}, from universities and programmes based there.`
            : `Open scholarships in ${countryInName(code)} and awards that accept ${demonym(code)} applicants.`,
          items: listings,
        })}
      />
      <nav aria-label="Breadcrumb" className="mb-3 text-[14px] text-ink-3">
        <Link href="/scholarships" className="hover:text-ink">
          Scholarships
        </Link>{" "}
        / <span aria-current="page">{name}</span>
      </nav>
      <header className="mb-6 flex flex-col gap-2.5">
        <h1 className="text-[34px] font-[740] leading-10 tracking-[-0.035em] lg:text-[48px] lg:leading-[52px]">{heading}</h1>
        <p className="text-[15px] text-ink-3">
          <span className="tabular">{listings.length}</span> open listings shown ·{" "}
          <a href="#usually-need" className="font-medium text-accent-soft-ink underline underline-offset-[3px]">
            what {demonym(code)} applicants usually need
          </a>
        </p>
        {hostedOnly ? (
          <>
            <p className="max-w-[680px] text-[17px] leading-[26px] text-ink-2">
              This page lists only opportunities hosted in {countryInName(code)}: the university, programme or event is based there. Each listing links to its official source and shows when we last checked it. Who can apply differs by award, so read each listing’s eligibility.
            </p>
            <p className="max-w-[680px] text-[15px] leading-[23px] text-ink-3">
              Looking for awards from other countries that you can apply to? Browse{" "}
              <Link href="/scholarships" className="font-medium text-accent-soft-ink underline underline-offset-[3px]">
                all scholarships
              </Link>{" "}
              or the{" "}
              <Link href="/scholarships/for/fully-funded" className="font-medium text-accent-soft-ink underline underline-offset-[3px]">
                fully funded
              </Link>{" "}
              list.
            </p>
          </>
        ) : (
          <p className="max-w-[680px] text-[17px] leading-[26px] text-ink-2">
            Every listing below links to its official source and shows when we last checked it. Local awards come first; open ones from abroad that accept applicants from{" "}
            {countryInName(code)} follow.
          </p>
        )}
      </header>

      {code === "NG" ? (
        <nav aria-label="How to find and prepare for Nigerian scholarships" className="mb-6 flex flex-wrap gap-x-5 gap-y-1 border-y border-line py-2">
          <Link href="/scholarships/for/closing-soon" className="inline-flex min-h-11 items-center text-[14px] font-semibold text-accent-soft-ink underline underline-offset-4">Scholarships closing soon</Link>
          <Link href="/guides/how-to-apply-for-scholarships-in-nigeria" className="inline-flex min-h-11 items-center text-[14px] font-semibold text-accent-soft-ink underline underline-offset-4">How to apply in Nigeria</Link>
        </nav>
      ) : null}

      <RuntimeHubList opportunities={listings} countryLabel={countryInName(code)} />

      <section id="usually-need" aria-labelledby="need-h" className="mt-10 scroll-mt-24 rounded-lg bg-surface p-5 shadow-1 sm:p-6">
        <div className="flex items-start gap-3.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-sm bg-accent-soft text-accent-soft-ink">
            <ClipboardList aria-hidden strokeWidth={1.8} className="size-5" />
          </span>
          <div className="flex flex-col gap-1.5">
            <h2 id="need-h" className="text-[17px] font-[650]">
              What you’ll usually need in {countryInName(code)}
            </h2>
            {need ? (
              <>
                <p className="text-[15px] leading-[22px] text-ink-2">{need.text}</p>
                <p className="text-[13px] text-ink-3">{need.sources} Each scholarship’s own list always wins.</p>
              </>
            ) : (
              <p className="text-[15px] leading-[22px] text-ink-2">
                We haven’t mapped requirements for {name} yet. Each listing shows exactly what that scholarship asks for.
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
