import type { Metadata } from "next";
import Link from "next/link";
import { RefereePrepTool } from "@/components/web/RefereePrepTool";
export const metadata:Metadata={title:"Free Scholarship Recommendation Request Email & Referee Brief Generator",description:"Prepare a scholarship recommendation request and evidence brief free. Copy, print or save as PDF. No fake university seals, signatures or official stationery.",alternates:{canonical:"/tools/scholarship-recommendation-letter"}};
type Props={searchParams:Promise<{school?:string}>};
export default async function ToolPage({searchParams}:Props){const q=await searchParams;const initialSchool=(typeof q.school==="string"?q.school:"").slice(0,130);
return <main className="mx-auto max-w-[1100px] px-5 pb-20 pt-8 lg:pt-14">
  <nav className="text-sm text-ink-3"><Link href="/recommendation-letters" className="hover:underline">Scholarship reference preparation</Link> / Free tool</nav>
  <div className="mb-9 max-w-3xl"><p className="mt-7 text-sm font-semibold uppercase text-accent-soft-ink">Free · no account required</p><h1 className="mt-3 text-4xl font-bold tracking-tight">Scholarship recommendation request & referee brief generator</h1><p className="mt-4 text-lg leading-8 text-ink-2">Make it easy for your lecturer, supervisor or employer to assess your real achievements. The referee remains the author of any recommendation, and this tool never creates an official university letterhead.</p></div>
  <RefereePrepTool initialSchool={initialSchool}/>
  <section className="mt-14 max-w-3xl"><h2 className="text-xl font-bold">Before submitting an application</h2><p className="mt-3 leading-7 text-ink-2">Some awards require a secure form or an official referee upload instead of a PDF. <Link href="/scholarship-references/chevening" className="underline">Chevening</Link> does not require official letterhead for references, while the Fulbright U.S. Student Study/Research track requests signed institutional stationery. Check your programme&apos;s current instructions first.</p></section>
</main>}