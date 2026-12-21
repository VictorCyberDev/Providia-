import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/web/JsonLd";
import { RuntimeHubList } from "@/components/web/RuntimeHubList";
import { getRuntimeOpportunities } from "@/data/runtime";
import { daysLeft } from "@/components/opportunity/DeadlineChip";
import { SITE_URL } from "@/lib/config";
import { cycle, topicBySlug } from "@/components/web/topics";
import { opportunitiesForTaxonomy } from "@/lib/search/taxonomy";
import { LOCALIZED_HUBS, localizedAlternates, localizedHub, localizedHubUi } from "@/content/localized-hubs";

type Params = { params: Promise<{ locale: string; section: string; topic: string }> };

function listingsForHub(hub: NonNullable<ReturnType<typeof localizedHub>>, opportunities: Awaited<ReturnType<typeof getRuntimeOpportunities>>) {
  if (hub.kind === "taxonomy") return opportunitiesForTaxonomy(opportunities, hub.englishSlug as "fellowships" | "grants");
  const topic = topicBySlug(hub.englishSlug);
  if (!topic) return [];
  return opportunities
    .filter((opportunity) => opportunity.trust === "verified" && (!opportunity.deadline || daysLeft(opportunity.deadline) >= 0) && topic.filter(opportunity))
    .sort((a, b) => (a.deadline || "9999-12-31").localeCompare(b.deadline || "9999-12-31"));
}

export function generateStaticParams() {
  return LOCALIZED_HUBS.map(({ locale, section, slug }) => ({ locale, section, topic: slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale, section, topic } = await params;
  const hub = localizedHub(locale, section, topic);
  if (!hub) return { title: "Page not found", robots: { index: false, follow: true } };
  const listings = listingsForHub(hub, await getRuntimeOpportunities());
  const canonical = SITE_URL + "/" + locale + "/" + section + "/" + topic;
  return {
    title: hub.title + " | Providia",
    description: hub.description,
    alternates: { canonical, languages: localizedAlternates(hub.englishSlug, SITE_URL) },
    robots: { index: listings.length >= 3, follow: true },
    openGraph: { type: "website", title: hub.title + " | Providia", description: hub.description, url: canonical, siteName: "Providia" },
    twitter: { card: "summary_large_image", title: hub.title + " | Providia", description: hub.description },
  };
}

export default async function LocalizedScholarshipHubPage({ params }: Params) {
  const { locale, section, topic } = await params;
  const hub = localizedHub(locale, section, topic);
  if (!hub) notFound();
  const opportunities = await getRuntimeOpportunities();
  const listings = listingsForHub(hub, opportunities);
  const ui = localizedHubUi(hub.locale);
  const canonical = SITE_URL + "/" + locale + "/" + section + "/" + topic;
  const related = LOCALIZED_HUBS.filter((item) => item.locale === hub.locale && item.englishSlug !== hub.englishSlug).slice(0, 5);
  const languageVersions = LOCALIZED_HUBS.filter((item) => item.englishSlug === hub.englishSlug);
  const englishPath = hub.kind === "taxonomy" ? "/" + hub.englishSlug : "/scholarships/for/" + hub.englishSlug;

  return (
    <main lang={hub.locale} className="mx-auto flex max-w-[1160px] flex-col gap-8 px-5 pb-16 pt-8 lg:px-10">
      <JsonLd data={{
        "@context": "https://schema.org",
        "@graph": [
          { "@type": "CollectionPage", name: hub.title, description: hub.description, url: canonical, inLanguage: hub.locale, isPartOf: { "@type": "WebSite", name: "Providia", url: SITE_URL } },
          { "@type": "BreadcrumbList", itemListElement: [
            { "@type": "ListItem", position: 1, name: "Providia", item: SITE_URL },
            { "@type": "ListItem", position: 2, name: hub.section, item: SITE_URL + "/" + locale + "/" + section },
            { "@type": "ListItem", position: 3, name: hub.title, item: canonical },
          ]},
          { "@type": "FAQPage", mainEntity: hub.faqs.map((faq) => ({ "@type": "Question", name: faq.q, acceptedAnswer: { "@type": "Answer", text: faq.a } })) },
          { "@type": "ItemList", itemListElement: listings.slice(0, 30).map((item, index) => ({ "@type": "ListItem", position: index + 1, name: item.title, url: SITE_URL + "/opportunities/" + (item.domain?.programmeSlug ?? item.slug) })) },
        ],
      }} />
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-[13px] text-ink-3">
        <Link href="/" className="hover:text-ink">Providia</Link><span aria-hidden="true">/</span>
        <Link href={"/" + locale + "/" + section} className="hover:text-ink">{hub.section}</Link><span aria-hidden="true">/</span>
        <span className="font-semibold text-ink">{hub.title}</span>
      </nav>

      <nav aria-label="Language versions" className="flex flex-wrap items-center gap-2 text-[12px]">
        <Link href={englishPath} className="rounded-full border border-line px-3 py-1.5 font-semibold text-ink-2 hover:bg-surface-2">English</Link>
        {languageVersions.map((version) => (
          <Link key={version.locale} href={"/" + version.locale + "/" + version.section + "/" + version.slug} aria-current={version.locale === hub.locale ? "page" : undefined} className={`rounded-full border px-3 py-1.5 font-semibold ${version.locale === hub.locale ? "border-accent bg-surface-2 text-ink" : "border-line text-ink-2 hover:bg-surface-2"}`}>
            {version.locale === "fr" ? "Français" : version.locale === "es" ? "Español" : "Português"}
          </Link>
        ))}
      </nav>
      <header className="relative overflow-hidden rounded-2xl border border-line bg-[radial-gradient(circle_at_82%_20%,rgba(91,140,255,0.30),transparent_34%),linear-gradient(125deg,#101b36,#172b55_58%,#244a73)] p-6 text-white shadow-1 sm:p-9">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-blue-100">{hub.locale === "fr" ? "Providia · Opportunités mondiales" : hub.locale === "es" ? "Providia · Oportunidades globales" : "Providia · Oportunidades globais"}</p>
        <h1 className="mt-4 max-w-[850px] text-[30px] font-bold leading-tight tracking-[-0.035em] sm:text-[42px]">{hub.title}</h1>
        <p className="mt-4 max-w-[800px] text-[15px] leading-7 text-blue-100">{hub.description}</p>
        <div className="mt-5 flex flex-wrap gap-2 text-[12px] font-semibold">
          <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1.5">{listings.length} {hub.locale === "fr" ? "opportunités vérifiées" : hub.locale === "es" ? "oportunidades verificadas" : "oportunidades verificadas"}</span>
          <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1.5">{hub.locale === "fr" ? "Sources officielles" : hub.locale === "es" ? "Fuentes oficiales" : "Fontes oficiais"}</span>
          <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1.5">{cycle()}</span>
        </div>
      </header>

      <section className="grid gap-3">
        {hub.intro.map((paragraph, index) => <p key={index} className="max-w-[900px] text-[16px] leading-7 text-ink-2">{paragraph}</p>)}
      </section>

      <section aria-label={hub.title} className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-[24px] font-bold tracking-[-0.02em] text-ink">{hub.locale === "fr" ? "Programmes actuellement ouverts" : hub.locale === "es" ? "Programas actualmente abiertos" : "Programas atualmente abertos"}</h2>
            <p className="mt-1 text-[14px] text-ink-3">{hub.locale === "fr" ? "Les critères et les dates sont ceux de la source officielle." : hub.locale === "es" ? "Los requisitos y las fechas proceden de la fuente oficial." : "Os critérios e prazos são os da fonte oficial."}</p>
          </div>
          <span className="text-[13px] font-semibold text-ink-3">{listings.length} {hub.locale === "fr" ? "résultats" : hub.locale === "es" ? "resultados" : "resultados"}</span>
        </div>
        <RuntimeHubList opportunities={listings} countryLabel={hub.locale === "fr" ? "toutes les régions" : hub.locale === "es" ? "todas las regiones" : "todas as regiões"} labels={ui} locale={hub.locale} />
      </section>

      <section className="grid gap-4 border-t border-line pt-7">
        <h2 className="text-[22px] font-bold text-ink">{hub.locale === "fr" ? "Questions fréquentes" : hub.locale === "es" ? "Preguntas frecuentes" : "Perguntas frequentes"}</h2>
        {hub.faqs.map((faq) => (
          <details key={faq.q} className="rounded-xl border border-line bg-surface p-4">
            <summary className="cursor-pointer text-[15px] font-semibold text-ink">{faq.q}</summary>
            <p className="mt-3 text-[14px] leading-6 text-ink-2">{faq.a}</p>
          </details>
        ))}
      </section>

      <section className="border-t border-line pt-7">
        <h2 className="text-[22px] font-bold text-ink">{hub.locale === "fr" ? "Explorer d’autres catégories" : hub.locale === "es" ? "Explorar otras categorías" : "Explorar outras categorias"}</h2>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-3">
          {related.map((item) => <Link key={item.slug} href={"/" + item.locale + "/" + item.section + "/" + item.slug} className="text-[14px] font-semibold text-accent-soft-ink underline underline-offset-[3px]">{item.title}</Link>)}
          <Link href="/scholarships" className="text-[14px] font-semibold text-accent-soft-ink underline underline-offset-[3px]">{hub.locale === "fr" ? "Toutes les bourses" : hub.locale === "es" ? "Todas las becas" : "Todas as bolsas"}</Link>
        </div>
      </section>
    </main>
  );
}
