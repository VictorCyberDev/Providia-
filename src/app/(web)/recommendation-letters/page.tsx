import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/web/JsonLd";
import { SITE_URL } from "@/lib/config";
import { COUNTRY_REFERENCE_GUIDES, SCHOLARSHIP_REFERENCE_GUIDES, SEO_SCHOOLS, countryPath, schoolPath, featuredSchools } from "@/content/recommendation-seo";
export const metadata: Metadata = { title:"Scholarship Recommendation Letters: Request, Format & Referee Tools",description:"Prepare a scholarship referee request, make an evidence brief, check official award rules and find guidance for 10 countries. No imitation university letterheads.",alternates:{canonical:"/recommendation-letters"} };
export default function RecommendationHub(){
  return <main className="mx-auto max-w-[1100px] px-5 pb-20 pt-8 lg:pt-14">
    <JsonLd data={{"@context":"https://schema.org","@type":"CollectionPage",name:"Scholarship recommendation letter preparation",url:`${SITE_URL}/recommendation-letters`,isPartOf:{"@type":"WebSite",name:"Providia",url:SITE_URL}}}/>
    <div className="max-w-3xl">
      <p className="text-sm font-semibold uppercase tracking-wide text-accent-soft-ink">Free scholarship application preparation</p>
      <h1 className="mt-3 text-4xl font-bold tracking-tight lg:text-5xl">Get your scholarship recommendation ready</h1>
      <p className="mt-5 text-lg leading-8 text-ink-2">Find out what a referee needs, prepare a request they can act on, and check the actual scholarship rules. A university name in our directory does not make a letter an official institutional document.</p>
      <div className="mt-7 flex flex-wrap gap-3"><Link href="/tools/scholarship-recommendation-letter" className="inline-flex min-h-11 items-center rounded-full bg-accent px-6 py-3 font-semibold text-white">Prepare a free referee request</Link><Link href="/scholarships" className="inline-flex min-h-11 items-center rounded-full border border-line px-6 py-3 font-semibold">Explore scholarships</Link></div>
    </div>
    <section className="mt-14" aria-labelledby="steps"><h2 id="steps" className="text-2xl font-bold">What to prepare before contacting a referee</h2>
      <ol className="mt-5 grid gap-4 md:grid-cols-3">
        {[
        {title:"Confirm the format",desc:"Some programmes request an online assessment; others ask for a signed letter or a programme-specific form. The scholarship's current instructions decide."},
        {title:"Give evidence, not a script",desc:"Share what the referee personally observed: coursework, research, leadership, employment, and the outcomes you can substantiate."},
        {title:"Respect confidentiality",desc:"Your referee should form their own opinion, sign only what they wrote or approved, and submit via the official channel."}
        ].map((s,i)=><li key={s.title} className="rounded-xl border border-line bg-surface p-5"><span className="text-sm font-bold text-accent-soft-ink">0{i+1}</span><h3 className="mt-2 font-bold">{s.title}</h3><p className="mt-2 text-sm leading-6 text-ink-2">{s.desc}</p></li>)}
      </ol>
    </section>
    <section className="mt-14"><h2 className="text-2xl font-bold">Find your country</h2><p className="mt-2 text-ink-2">Country-level guidance is informational. Always follow your destination scholarship's requirements.</p><ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{COUNTRY_REFERENCE_GUIDES.map(c=><li key={c.code}><Link href={countryPath(c)} className="flex min-h-14 items-center rounded-lg border border-line bg-surface px-4 font-semibold hover:text-accent-soft-ink">{c.name}</Link></li>)}</ul></section>
    <section className="mt-14"><h2 className="text-2xl font-bold">Reference rules by scholarship</h2><div className="mt-5 grid gap-4 md:grid-cols-2">{SCHOLARSHIP_REFERENCE_GUIDES.map(g=><Link href={`/scholarship-references/${g.slug}`} key={g.slug} className="rounded-xl border border-line bg-surface p-5 hover:shadow-2"><h3 className="text-lg font-bold">{g.name}</h3><p className="mt-2 text-sm leading-6 text-ink-2">{g.subtitle}</p></Link>)}</div></section>
    <section className="mt-14"><h2 className="text-2xl font-bold">University-specific preparation</h2><p className="mt-2 text-ink-2">Our international directory covers 350 institutions. The selected institution profiles below link to its public identity record and a referee preparation tool—not a university-issued letterhead.</p><div className="mt-5 grid gap-3 sm:grid-cols-2">{featuredSchools().map(s=><Link key={s.name} href={schoolPath(s)} className="rounded-lg border border-line bg-surface p-4 hover:text-accent-soft-ink">{s.name}</Link>)}</div><p className="mt-4 text-sm text-ink-3">{SEO_SCHOOLS.length} university preparation pages are available in the initial set; further pages are held out of indexing until unique editorial review.</p><p className="mt-3 text-sm"><Link href="/university-document-templates" className="font-semibold text-accent-soft-ink underline underline-offset-4">Find all 350 universities and prepare a free, unofficial document</Link></p></section>
  </main>;
}