"use client";
import Link from "next/link";
import { track } from "@/lib/analytics";

type Props={surface:string; country?:string; school?:string; label?:string; className?:string};
export function RecommendationConversion({surface,country,school,label="Save my application plan",className=""}:Props){
  const query = new URLSearchParams({ref:"recommendation-seo",intent:"scholarship-readiness"});
  return (
    <div className={`rounded-2xl border border-line bg-surface p-5 shadow-1 sm:p-7 ${className}`}>
      <p className="text-xs font-semibold uppercase tracking-widest text-accent-soft-ink">Your next step</p>
      <h2 className="mt-2 text-2xl font-bold tracking-tight text-ink">Turn the referee request into a complete scholarship application</h2>
      <p className="mt-2 text-sm leading-6 text-ink-2">Draft for free. Create a Providia account to organize scholarships, track deadlines, and manage your next application steps. No university endorsement or scholarship award is implied.</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link href={`/signup?${query}`} onClick={()=>track("seo_recommendation_signup_click",{surface,country:country??"",school:school??""})} className="inline-flex min-h-11 items-center rounded-full bg-accent px-6 py-3 text-sm font-semibold text-white">{label}</Link>
        <Link href="/scholarships" onClick={()=>track("seo_recommendation_scholarships_click",{surface,country:country??""})} className="inline-flex min-h-11 items-center rounded-full px-4 py-3 text-sm font-semibold text-accent-soft-ink underline underline-offset-4">Browse scholarships freely</Link>
      </div>
    </div>
  );
}
