import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/web/JsonLd";
import { LOCALIZED_HUBS, type ProvidiaLocale } from "@/content/localized-hubs";
import { SITE_URL } from "@/lib/config";

type Params = { params: Promise<{ locale: string; section: string }> };
const SECTION = { fr: "bourses", es: "becas", pt: "bolsas" } as const;
const valid = (locale: string, section: string): locale is ProvidiaLocale => locale in SECTION && SECTION[locale as ProvidiaLocale] === section;

export function generateStaticParams() {
  return (Object.entries(SECTION) as Array<[ProvidiaLocale, string]>).map(([locale, section]) => ({ locale, section }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale, section } = await params;
  if (!valid(locale, section)) return { title: "Page not found", robots: { index: false, follow: true } };
  const title = locale === "fr" ? "Bourses et financements internationaux" : locale === "es" ? "Becas y financiación internacional" : "Bolsas e financiamento internacional";
  const description = locale === "fr"
    ? "Explorez des bourses internationales, des financements doctoraux, des fellowships et des subventions de recherche dans plusieurs destinations."
    : locale === "es"
      ? "Explora becas internacionales, financiación doctoral, fellowships y subvenciones de investigación en distintos destinos."
      : "Explore bolsas internacionais, financiamento de doutorado, fellowships e subsídios de pesquisa em diferentes destinos.";
  return { title: title + " | Providia", description, alternates: { canonical: SITE_URL + "/" + locale + "/" + section }, robots: { index: true, follow: true } };
}

export default async function LocalizedFundingIndex({ params }: Params) {
  const { locale, section } = await params;
  if (!valid(locale, section)) notFound();
  const hubs = LOCALIZED_HUBS.filter((hub) => hub.locale === locale && hub.section === section);
  const title = locale === "fr" ? "Bourses et financements internationaux" : locale === "es" ? "Becas y financiación internacional" : "Bolsas e financiamento internacional";
  const description = locale === "fr"
    ? "Parcourez les opportunités mondiales par admissibilité, couverture financière, niveau d’études, recherche et destination."
    : locale === "es"
      ? "Explora oportunidades globales por elegibilidad, cobertura financiera, nivel académico, investigación y destino."
      : "Explore oportunidades globais por elegibilidade, cobertura financeira, nível académico, pesquisa e destino.";

  return (
    <main lang={locale} className="mx-auto flex max-w-[1160px] flex-col gap-8 px-5 pb-16 pt-8 lg:px-10">
      <JsonLd data={{
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: title,
        description,
        url: SITE_URL + "/" + locale + "/" + section,
        inLanguage: locale,
        mainEntity: { "@type": "ItemList", itemListElement: hubs.map((hub, index) => ({ "@type": "ListItem", position: index + 1, name: hub.title, url: SITE_URL + "/" + locale + "/" + section + "/" + hub.slug })) },
      }} />
      <header className="rounded-2xl border border-line bg-[radial-gradient(circle_at_82%_20%,rgba(91,140,255,0.28),transparent_34%),linear-gradient(125deg,#101b36,#172b55_58%,#244a73)] p-7 text-white sm:p-9">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-blue-100">Providia · {section}</p>
        <h1 className="mt-4 max-w-[850px] text-[32px] font-bold leading-tight tracking-[-0.035em] sm:text-[44px]">{title}</h1>
        <p className="mt-4 max-w-[800px] text-[15px] leading-7 text-blue-100">{description}</p>
      </header>
      <nav aria-label="Language versions" className="flex flex-wrap items-center gap-2 text-[12px]">
        {(["fr", "es", "pt"] as ProvidiaLocale[]).map((language) => (
          <Link key={language} href={"/" + language + "/" + SECTION[language]} aria-current={language === locale ? "page" : undefined} className={`rounded-full border px-3 py-1.5 font-semibold ${language === locale ? "border-accent bg-surface-2 text-ink" : "border-line text-ink-2 hover:bg-surface-2"}`}>
            {language === "fr" ? "Français" : language === "es" ? "Español" : "Português"}
          </Link>
        ))}
        <Link href="/scholarships" className="rounded-full border border-line px-3 py-1.5 font-semibold text-ink-2 hover:bg-surface-2">English</Link>
      </nav>
      <section className="grid gap-4 md:grid-cols-2">
        {hubs.map((hub) => (
          <Link key={hub.slug} href={"/" + locale + "/" + section + "/" + hub.slug} className="group rounded-xl border border-line bg-surface p-5 transition-colors hover:bg-surface-2">
            <h2 className="text-[19px] font-bold text-ink group-hover:text-accent-soft-ink">{hub.title}</h2>
            <p className="mt-2 text-[14px] leading-6 text-ink-2">{hub.description}</p>
            <span className="mt-4 inline-block text-[13px] font-semibold text-accent-soft-ink">{locale === "fr" ? "Explorer les opportunités" : locale === "es" ? "Explorar oportunidades" : "Explorar oportunidades"} →</span>
          </Link>
        ))}
      </section>
      <p className="text-[13px] leading-6 text-ink-3">
        {locale === "fr" ? "Les noms des programmes et les liens de candidature restent ceux publiés par les organismes officiels. Les critères d’éligibilité varient selon chaque appel." : locale === "es" ? "Los nombres de los programas y los enlaces de solicitud se mantienen como los publica cada entidad oficial. Los requisitos varían según la convocatoria." : "Os nomes dos programas e os links de candidatura são mantidos conforme publicados pelas entidades oficiais. Os critérios variam em cada edital."}
      </p>
    </main>
  );
}
