"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { authHeader } from "@/lib/supabase/client";
import { useAdmin } from "@/lib/adminApi";
import { LoadState, PageHead, when } from "./parts";
import { Panel } from "./Panel";

type Status = "applied" | "approved" | "active" | "paused" | "rejected";
type AmbassadorRow = { id:string; status:Status; institution:string; country:string|null; role?:string; program?:string; profileUrl?:string; primaryChannel?:string; audienceSize?:string; experience?:string; motivation?:string; first30Days?:string; heardAbout?:string; source?:Record<string,string>; appliedAt:string; visits?:number; signups?:number; activated?:number; outcomes?:number };
type ProgramRow = { id:string; userId:string; name:string; email:string; institution:string; country:string; status:Status; program:{ currentLevel:{name:string;key:string}; impact:{signups:number;qualifiedActivations:number;plus:number;completedMissions:number;points:number}; earnings:{eligible:boolean;paidMinor:number;pendingMinor:number} } };
type CampusRow = { institution:string; ambassadors:number; active:number; signups:number; qualifiedActivations:number; plus:number; missions:number };
type ProgramSnapshot = { summary:{applications:number;approved:number;active:number;qualifiedActivations:number;plus:number}; ambassadors:ProgramRow[]; campuses:CampusRow[] };
type Data = { ambassadors:AmbassadorRow[]; program?:ProgramSnapshot };
const n=(v:number|undefined)=>Number(v??0).toLocaleString("en-GB");

async function transition(id:string,to:Status){const res=await fetch("/api/partners/admin/ambassadors",{method:"POST",headers:{"Content-Type":"application/json",...(await authHeader())},body:JSON.stringify({action:"transition",id,to})}).catch(()=>null);const j=await res?.json().catch(()=>null) as {error?:string;complete?:boolean}|null;return{ok:Boolean(res?.ok),error:j?.error,complete:j?.complete};}

export function AmbassadorProgramAdmin(){
 const {data,state,reload}=useAdmin<Data>("/api/partners/admin/ambassadors");
 const [filter,setFilter]=useState<"all"|Status>("all"); const [busy,setBusy]=useState<string|null>(null);
 const rows=data?.ambassadors??[]; const program=data?.program; const byId=useMemo(()=>new Map((program?.ambassadors??[]).map(x=>[x.id,x])),[program]);
 const visible=filter==="all"?rows:rows.filter(r=>r.status===filter);
 const top=[...(program?.ambassadors??[])].sort((a,b)=>b.program.impact.qualifiedActivations-a.program.impact.qualifiedActivations||b.program.impact.plus-a.program.impact.plus).slice(0,8);
 const move=async(row:AmbassadorRow,to:Status)=>{setBusy(row.id);const r=await transition(row.id,to);setBusy(null);if(!r.ok){toast(`Could not move ambassador to ${to}${r.error?`: ${r.error.replace(/_/g," ")}`:""}.`,{tone:"error"});return;}if(to==="approved")toast(r.complete===false?"Approved, but onboarding or the approval email is not complete yet. Open the application to see the email state.":"Approved. Onboarding provisioned and the approval email was accepted by the provider.");else toast(`Ambassador moved to ${to}.`);reload();};
 return <div className="flex flex-col gap-6">
  <PageHead title="Ambassador Growth Command Center" sub="See every applicant, ambassador, campus, level, qualified activation, mission and Plus outcome. Open any ambassador to preview their exact progressive experience without impersonating them." />
  <LoadState state={state}/>
  {data&&<>
   <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">{[
    ["Applications",program?.summary.applications??rows.length],["Approved",program?.summary.approved??0],["Active",program?.summary.active??rows.filter(r=>r.status==="active").length],["Qualified activations",program?.summary.qualifiedActivations??0],["Plus conversions",program?.summary.plus??0],["Campuses",program?.campuses.length??0]
   ].map(([l,v])=><div key={String(l)} className="rounded-xl border border-line bg-surface p-4 shadow-1"><div className="text-[11px] text-ink-3">{l}</div><div className="mt-1 text-[24px] font-[700]">{n(Number(v))}</div></div>)}</div>

   <div className="grid gap-5 xl:grid-cols-2">
    <Panel title="Top ambassadors" meta="Ranked by qualified activation, then Plus impact — not raw clicks.">
     <div className="flex flex-col divide-y divide-line">{top.length?top.map((a,i)=><Link key={a.id} href={`/admin/people/ambassadors/${a.id}`} className="grid grid-cols-[32px_1fr_auto] gap-3 py-3 hover:opacity-80"><span className="text-[13px] font-semibold text-ink-3">#{i+1}</span><span><strong className="block text-[14px]">{a.name||a.email||a.institution}</strong><span className="text-[12px] text-ink-3">{a.institution} · {a.program.currentLevel.name}</span></span><span className="text-right"><strong className="block text-[14px]">{n(a.program.impact.qualifiedActivations)} QAU</strong><span className="text-[12px] text-ink-3">{n(a.program.impact.plus)} Plus</span></span></Link>):<p className="text-[13px] text-ink-3">No ranked impact yet.</p>}</div>
    </Panel>
    <Panel title="Campus leaderboard" meta="Shows which schools and communities are actually producing activation.">
     <div className="overflow-x-auto"><table className="w-full text-left text-[12px]"><thead className="text-ink-3"><tr><th className="pb-2">Campus</th><th>Active</th><th>QAU</th><th>Plus</th><th>Missions</th></tr></thead><tbody>{(program?.campuses??[]).slice(0,10).map(c=><tr key={c.institution} className="border-t border-line"><td className="py-2 font-semibold">{c.institution}</td><td>{n(c.active)}</td><td>{n(c.qualifiedActivations)}</td><td>{n(c.plus)}</td><td>{n(c.missions)}</td></tr>)}</tbody></table></div>
    </Panel>
   </div>

   <Panel title="Application & ambassador pipeline"><div className="flex flex-wrap items-center gap-2">{(["all","applied","approved","active","paused","rejected"] as const).map(s=><Button key={s} size="sm" variant={filter===s?"secondary":"quiet"} onClick={()=>setFilter(s)}>{s[0].toUpperCase()+s.slice(1)}</Button>)}<Link className="ml-auto text-[13px] font-semibold underline" href="/partners/ambassador" target="_blank">Open live application ↗</Link></div></Panel>

   <div className="flex flex-col gap-4">{visible.map(a=>{const p=byId.get(a.id);return <article key={a.id} className="rounded-2xl border border-line bg-surface p-5 shadow-1">
    <div className="flex flex-wrap items-start justify-between gap-4"><div><div className="flex flex-wrap items-center gap-2"><h2 className="text-[19px] font-[680]">{p?.name||a.institution}</h2><Badge>{a.status}</Badge>{p&&<Badge>{p.program.currentLevel.name}</Badge>}</div><p className="mt-1 text-[13px] text-ink-3">{p?.email||"Email unavailable"} · {a.institution}{a.country?` · ${a.country}`:""} · Applied {when(a.appliedAt)}</p></div><div className="flex flex-wrap gap-2">{a.status==="applied"&&<><Button size="sm" disabled={busy===a.id} onClick={()=>void move(a,"approved")}>Approve + onboard</Button><Link className="inline-flex items-center px-2 text-[13px] font-semibold underline" href={`/admin/people/ambassadors/${a.id}?review=1`}>Review / reject</Link></>}{a.status==="approved"&&<Button size="sm" disabled={busy===a.id} onClick={()=>void move(a,"active")}>Activate</Button>}{a.status==="active"&&<Button size="sm" variant="secondary" onClick={()=>void move(a,"paused")}>Pause</Button>}{a.status==="paused"&&<Button size="sm" onClick={()=>void move(a,"active")}>Resume</Button>}<Link className="inline-flex items-center px-2 text-[13px] font-semibold underline" href={`/admin/people/ambassadors/${a.id}`}>Preview their page</Link></div></div>
    <div className="mt-4 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">{[["Visits",a.visits],["Signups",p?.program.impact.signups??a.signups],["QAU",p?.program.impact.qualifiedActivations??a.activated],["Missions",p?.program.impact.completedMissions],["Plus",p?.program.impact.plus],["Points",p?.program.impact.points]].map(([l,v])=><div key={String(l)} className="rounded-xl bg-surface-2 p-3"><div className="text-[10px] uppercase tracking-wide text-ink-3">{l}</div><div className="mt-1 text-[18px] font-semibold">{n(Number(v??0))}</div></div>)}</div>
    {(a.motivation||a.first30Days)&&<details className="mt-4 rounded-xl border border-line p-4"><summary className="cursor-pointer text-[13px] font-semibold">Review application detail</summary><div className="mt-3 grid gap-4 md:grid-cols-2"><div><div className="text-[11px] text-ink-3">Why Providia</div><p className="mt-1 whitespace-pre-wrap text-[13px] leading-5">{a.motivation}</p></div><div><div className="text-[11px] text-ink-3">First 30 days</div><p className="mt-1 whitespace-pre-wrap text-[13px] leading-5">{a.first30Days}</p></div></div></details>}
   </article>})}</div>
  </>}
 </div>;
}
