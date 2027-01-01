import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/web/JsonLd";
import { SITE_URL } from "@/lib/config";
import { SCHOLARSHIP_REFERENCE_GUIDES, referenceGuideFor } from "@/content/recommendation-seo";
type Props={params:Promise<{slug:string}>};
export const dynamicParams=false;
export function generateStaticParams(){return SCHOLARSHIP_REFERENCE_GUIDES.map(g=>({slug:g.slug}));}
export async function generateMetadata({params}:Props):Promise<Metadata>{const s=referenceGuideFor((await params).slug);if(!s)return {robots:{index:false}};return {title:`${s.name} Recommendation Letter Requirements & Referee Checklist`,description:s.subtitle,alternates:{canonical:`/scholarship-references/${s.slug}`}};}
export default async function ReferenceRequirements({params}:Props){const g=referenceGuideFor((await params).slug);if(!g)notFound();return <article className="mx-auto max-w-[840px] px-5 pb-20 pt-8 lg:pt-14">
  <JsonLd data={{"@context":"https://schema.org","@type":"BreadcrumbList",itemListElement:[{"@type":"ListItem",position:1,name:"Recommendation letters",item:`${SITE_URL}/recommendation-letters`},{"@type":"ListItem",position:2,name:g.name,item:`${SITE_URL}/scholarship-references/${g.slug}`}]}}/>
  <nav className="text-sm text-ink-3"><Link href="/recommendation-letters" className="hover:underline">Recommendation preparation</Link> / {g.name}</nav>
  <h1 className="mt-5 text-4xl font-bold tracking-tight">{g.name}: recommendation letter requirements</h1><p className="mt-5 text-lg leading-8 text-ink-2">{g.subtitle}</p>
  <p className="mt-6"><a href={g.officialUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent-soft-ink underline">Verify current instructions on the official scholarship site</a></p>
  <div className="mt-10 grid gap-5 md:grid-cols-2"><section className="rounded-xl border border-line bg-surface p-6"><h2 className="text-xl font-bold">What&apos;s requested</h2><p className="mt-3 leading-7 text-ink-2">{g.requirement}</p></section><section className="rounded-xl border border-line bg-surface p-6"><h2 className="text-xl font-bold">Letterhead, form or upload?</h2><p className="mt-3 leading-7 text-ink-2">{g.format}</p></section></div>
  <section className="mt-9"><h2 className="text-2xl font-bold">How to help your referee</h2><p className="mt-3 leading-7 text-ink-2">{g.authorAdvice}</p></section>
  <section className="mt-9"><h2 className="text-2xl font-bold">Action checklist</h2><ol className="mt-4 list-decimal space-y-3 pl-6 leading-7 text-ink-2">{g.applicantSteps.map(step=><li key={step}>{step}</li>)}</ol></section>
  <p className="mt-9 rounded-lg bg-surface-2 p-5 text-sm leading-6 text-ink-2">{g.disclaimer}</p>
  <section className="mt-9 rounded-xl border border-line bg-surface p-6"><h2 className="text-xl font-bold">Prepare the evidence, not the referee&apos;s decision</h2><p className="mt-3 text-sm leading-6 text-ink-2">Use the free tool to request an independent recommendation and share factual background. If the award uses a confidential form, only the referee should complete it.</p><Link href="/tools/scholarship-recommendation-letter" className="mt-5 inline-flex min-h-11 items-center rounded-full bg-accent px-5 py-3 font-semibold text-white">Prepare a free referee request</Link></section>
</article>}