"use client";
import { useEffect, useState } from "react";
type Report={days:number;totals:{sessions:number;organicReferrerSessions:number;toolSessions:number;signupClickSessions:number;signupPageSessions:number;signedInObservedSessions:number};pages:Array<{path:string;sessions:number;tools:number;signupClicks:number}>;truncated:boolean;measuredAt:string;note:string};
export function RecommendationSeoAdmin(){
  const [days,setDays]=useState(30);
  const [report,setReport]=useState<Report|null>(null);
  const [error,setError]=useState("");
  useEffect(()=>{let alive=true;fetch(`/api/admin/recommendation-seo?days=${days}`,{cache:"no-store"}).then(r=>{if(!r.ok)throw new Error("No analytics data or administrator permission");return r.json();}).then(data=>{if(alive){setReport(data);setError("");}}).catch(err=>{if(alive){setError(err instanceof Error?err.message:"Error");setReport(null);}});return()=>{alive=false;};},[days]);
  return <div className="mx-auto max-w-[1100px] px-5 py-8">
    <h1 className="text-3xl font-bold">Recommendation SEO acquisition</h1>
    <p className="mt-3 text-sm text-ink-2">First-party analytics: visible page visits, tool usage and downstream actions. Search Console impressions and rankings are not included.</p>
    <div className="mt-5 flex flex-wrap gap-2">{[7,30,90].map(d=><button key={d} type="button" aria-pressed={days===d} onClick={()=>setDays(d)} className="min-h-11 rounded-lg border border-line px-4 text-sm font-semibold">{d} days</button>)}</div>
    {error&&<p role="alert" className="mt-5 text-sm">{error}</p>}
    {!report&&!error&&<p className="mt-5">Loading...</p>}
    {report&&<><dl className="mt-7 grid grid-cols-2 gap-3 lg:grid-cols-3">
      {[
      ["Landing sessions",report.totals.sessions],["Search-referrer sessions",report.totals.organicReferrerSessions],["Tool-used sessions",report.totals.toolSessions],
      ["Signup CTA click sessions",report.totals.signupClickSessions],["Signup-page sessions",report.totals.signupPageSessions],["Subsequent signed-in sessions (not registrations)",report.totals.signedInObservedSessions]
      ].map(([label,value])=><div key={String(label)} className="rounded-xl border border-line bg-surface p-4"><dt className="text-sm text-ink-3">{label}</dt><dd className="mt-2 text-2xl font-bold">{Number(value).toLocaleString("en-GB")}</dd></div>)}
      </dl>
      <h2 className="mt-10 text-xl font-bold">Acquisition landing pages (at least 5 sessions)</h2>
      {report.pages.length===0?<p className="mt-3 text-ink-2">Not enough qualifying sessions yet.</p>:<div className="mt-4 overflow-x-auto"><table className="min-w-[620px] w-full text-left text-sm"><thead><tr><th scope="col" className="p-3">Landing page</th><th scope="col" className="p-3">Sessions</th><th scope="col" className="p-3">Tool use</th><th scope="col" className="p-3">Signup clicks</th></tr></thead><tbody>{report.pages.map(p=><tr key={p.path} className="border-t border-line"><th scope="row" className="break-all p-3 font-normal">{p.path}</th><td className="p-3">{p.sessions}</td><td className="p-3">{p.tools}</td><td className="p-3">{p.signupClicks}</td></tr>)}</tbody></table></div>}
      <p className="mt-6 text-xs leading-5 text-ink-3">{report.note} {report.truncated?"The result was capped at 10,000 recent events; longer-term totals may be understated.":""}</p>
    </>}
  </div>;
}
