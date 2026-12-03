import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { COUNTRY_REFERENCE_GUIDES, SEO_SCHOOLS, countryFor, schoolPath } from "@/content/recommendation-seo";
import { JsonLd } from "@/components/web/JsonLd";
import { SITE_URL } from "@/lib/config";
type Props={params:Promise<{country:string}>};
export const dynamicParams=false;
export function generateStaticParams(){return COUNTRY_REFERENCE_GUIDES.map(x=>({country:x.slug}));}
export async function generateMetadata({params}:Props):Promise<Metadata>{const c=countryFor((await params).country);if(!c)return {title:"Country guide",robots:{index:false}};return {title:`Scholarship Recommendation Letters in ${c.name}: Referee Guide & Tool`,description:`Get scholarship referee request guidance for students in ${c.name}, check official requirements and prepare a free evidence brief.`,alternates:{canonical:`/recommendation-letters/${c.slug}`}};}
export default async function CountryPage({params}:Props){const c=countryFor((await params).country);if(!c)notFound();const schools=SEO_SCHOOLS.filter(x=>x.code===c.code);
return <article className="mx-auto max-w-[930px] px-5 pb-20 pt-8 lg:pt-14">
  <JsonLd data={{"@context":"https://schema.org","@type":"BreadcrumbList",itemListElement:[{"@type":"ListItem",position:1,name:"Recommendation letters",item:`${SITE_URL}/recommendation-letters`},{"@type":"ListItem",position:2,name:c.name,item:`${SITE_URL}/recommendation-letters/${c.slug}`}]}}/>
  <nav className="text-sm text-ink-3"><Link href="/recommendation-letters" className="hover:underline">Recommendation preparation</Link> / {c.name}</nav>
  <h1 className="mt-5 text-4xl font-bold tracking-tight">Scholarship recommendation letters for students in {c.name}</h1>
  <p className="mt-5 text-lg leading-8 text-ink-2">{c.applicantContext}</p>
  <div className="mt-7 flex flex-wrap gap-3"><Link href="/tools/scholarship-recommendation-letter" className="inline-flex min-h-11 items-center rounded-full bg-accent px-5 py-3 font-semibold text-white">Prepare free referee briefing</Link><Link href="/scholarships" className="inline-flex min-h-11 items-center rounded-full border border-line px-5 py-3 font-semibold">Find scholarships</Link></div>
  <section className="mt-12 grid gap-5 md:grid-cols-2"><div className="rounded-xl border border-line bg-surface p-6"><h2 className="text-xl font-bold">Who should write it?</h2><p className="mt-3 leading-7 text-ink-2">{c.refereeAdvice}</p></div><div className="rounded-xl border border-line bg-surface p-6"><h2 className="text-xl font-bold">What documents should you prepare?</h2><p className="mt-3 leading-7 text-ink-2">{c.documentAdvice}</p></div></section>
  <section className="mt-9 rounded-xl bg-surface-2 p-6"><h2 className="text-xl font-bold">Important local distinction</h2><p className="mt-3 leading-7 text-ink-2">{c.nuance}</p></section>
  <section className="mt-12"><h2 className="text-2xl font-bold">University preparation profiles in {c.name}</h2><p className="mt-2 text-sm text-ink-3">Identity data from public institutional sites and ROR. This is not an institutional partnership or a source of official stationery.</p><ul className="mt-5 grid gap-3 md:grid-cols-2">{schools.map(s=><li key={s.slug}><Link href={schoolPath(s)} className="flex min-h-14 items-center rounded-lg border border-line bg-surface px-4 font-semibold hover:text-accent-soft-ink">{s.name}</Link></li>)}</ul></section>
  <section className="mt-12"><h2 className="text-2xl font-bold">Avoid the common reference mistakes</h2><ul className="mt-4 list-disc space-y-3 pl-6 leading-7 text-ink-2"><li>Do not give a referee a forged signature, institutional crest or letterhead.</li><li>Do not submit a generic PDF where the scholarship requires a secure referee-only online form.</li><li>Do not state facts the referee cannot independently verify.</li><li>Confirm the current application cycle, language and submission deadline on the provider&apos;s website.</li></ul></section>
  <p className="mt-12 border-t border-line pt-5 text-sm text-ink-3">Prepared by Providia. Guidance is not issued, approved or endorsed by any named university.</p>
</article>}