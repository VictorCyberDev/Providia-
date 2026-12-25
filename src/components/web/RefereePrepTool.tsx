"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { track } from "@/lib/analytics";

type Kind="request"|"brief";
const tidy=(s:string,n=450)=>s.trim().slice(0,n);
function makeContent(kind:Kind,info:{student:string;school:string;referee:string;award:string;deadline:string;proof:string}):string{
  const student=tidy(info.student,100)||"the student";
  const school=tidy(info.school,130)||"my institution";
  const referee=tidy(info.referee,90)||"Professor / Dr";
  const award=tidy(info.award,140)||"a scholarship opportunity";
  const deadline=tidy(info.deadline,60)||"the programme's deadline";
  const proof=tidy(info.proof,500)||"[Add two specific, verifiable pieces of work you personally completed]";
  if(kind==="request") return [
    `Subject: Independent recommendation request for ${award}`,"",
    `Dear ${referee},`,"",
    `I am preparing an application for ${award} and would be grateful if you would consider writing an independent reference based on your knowledge of my work.`,
    `I am associated with ${school}. The relevant deadline is ${deadline}. I can share the official scholarship instructions and submission link so you can confirm the required format and send your assessment directly if the programme asks for it.`,"",
    "Some background you may find useful:",proof,"",
    "Please feel entirely free to decline if you do not feel you know my work well enough to make a fair recommendation. I will not draft or submit your confidential evaluation on your behalf.","",
    "Thank you for considering my request.","",
    `Kind regards,\n${student}`
  ].join("\n");
  return [
    "UNOFFICIAL STUDENT EVIDENCE BRIEF — FOR REFEREE REVIEW ONLY",
    "Not issued, signed, or endorsed by a university.",
    "",
    `Student: ${student}`,
    `Institution associated with student: ${school}`,
    `Target award or programme: ${award}`,
    `Application deadline supplied by student: ${deadline}`,
    "",
    "Facts the referee may independently evaluate:",
    proof,"",
    "Referee checklist:",
    "• Confirm the official award's reference format and deadline.",
    "• Use examples the referee has personally observed; correct any errors in these notes.",
    "• Use an official referee-only portal, institutional stationery, or form only when required and authorized.",
    "• Write and submit the recommendation independently. Do not substitute this briefing for the reference.",
  ].join("\n");
}
export function RefereePrepTool({initialSchool=""}:{initialSchool?:string}){
  const [kind,setKind]=useState<Kind>("request");
  const [student,setStudent]=useState("");
  const [school,setSchool]=useState(initialSchool);
  const [referee,setReferee]=useState("");
  const [award,setAward]=useState("");
  const [deadline,setDeadline]=useState("");
  const [proof,setProof]=useState("");
  const [notice,setNotice]=useState("");
  const content=useMemo(()=>makeContent(kind,{student,school,referee,award,deadline,proof}),[kind,student,school,referee,award,deadline,proof]);
  const copy=async()=>{
    try{await navigator.clipboard.writeText(content);setNotice("Copied. Review all details before sending.");track("seo_reference_copy",{mode:kind});}
    catch{setNotice("Clipboard access was unavailable. Select and copy the preview text below.");}
  };
  return <div className="grid gap-8 lg:grid-cols-2">
    <section className="rounded-xl border border-line bg-surface p-5 lg:p-7" aria-labelledby="tool-title">
      <h2 id="tool-title" className="text-xl font-bold">Create your own preparation materials</h2>
      <p className="mt-2 text-sm leading-6 text-ink-2">Works without signup. Information stays in this page until you choose to copy or print it. We do not submit your recommendation to any institution.</p>
      <fieldset className="mt-5"><legend className="mb-2 text-sm font-semibold">Choose document type</legend><div className="flex flex-wrap gap-3">
        <label htmlFor="referee-tool-request" className="flex min-h-11 items-center gap-2"><input id="referee-tool-request" type="radio" name="referee-tool-mode" checked={kind==="request"} onChange={()=>{setKind("request");track("seo_reference_mode",{mode:"request"});}}/> Request email</label>
        <label htmlFor="referee-tool-brief" className="flex min-h-11 items-center gap-2"><input id="referee-tool-brief" type="radio" name="referee-tool-mode" checked={kind==="brief"} onChange={()=>{setKind("brief");track("seo_reference_mode",{mode:"brief"});}}/> Evidence briefing</label>
      </div></fieldset>
      <div className="mt-5 grid gap-4">
        {[
        {label:"Your name",value:student,set:setStudent,placeholder:"Your name"},
        {label:"University or organisation",value:school,set:setSchool,placeholder:"University of Ghana"},
        {label:"Referee's name",value:referee,set:setReferee,placeholder:"Dr. Example"},
        {label:"Scholarship or programme",value:award,set:setAward,placeholder:"Chevening or a named programme"},
        {label:"Deadline (check the official source)",value:deadline,set:setDeadline,placeholder:"e.g., 15 December 2026"}
        ].map(x=><label key={x.label} className="grid gap-1 text-sm font-semibold">{x.label}<input value={x.value} onChange={e=>x.set(e.target.value.slice(0,140))} placeholder={x.placeholder} className="min-h-11 rounded-md border border-line bg-surface-2 px-3 py-2 font-normal text-ink" /></label>)}
        <label className="grid gap-1 text-sm font-semibold">Evidence the referee personally knows about<textarea value={proof} onChange={e=>setProof(e.target.value.slice(0,500))} placeholder="E.g., supervised lab study; your role; outcome; dates. Do not invent details." rows={5} className="rounded-md border border-line bg-surface-2 px-3 py-2 font-normal text-ink"/></label>
      </div>
      <p className="mt-4 text-xs leading-5 text-ink-3">The referee decides what to write or submit. Some awards prohibit applicant-written references or require secure online forms.</p>
    </section>
    <section className="flex flex-col gap-4">
      <div data-referee-preview className="rounded-xl border border-line bg-surface p-5 shadow-1 lg:p-7">
        <p className="text-xs font-bold uppercase tracking-wide text-ink-3">Unofficial personal preparation material</p>
        <h2 className="mt-3 text-xl font-bold">{kind==="request"?"Email to ask your referee":"Evidence notes for your referee"}</h2>
        <pre data-testid="referee-tool-preview" className="mt-5 whitespace-pre-wrap break-words font-sans text-sm leading-7 text-ink-2">{content}</pre>
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={copy} className="inline-flex min-h-11 items-center rounded-full bg-accent px-5 py-3 font-semibold text-white">Copy {kind==="request"?"request":"brief"}</button>
        <button type="button" onClick={()=>{track("seo_reference_print",{mode:kind});window.print();}} className="inline-flex min-h-11 items-center rounded-full border border-line px-5 py-3 font-semibold">Print / save as PDF</button>
      </div>
      <p role="status" className="text-sm text-ink-2">{notice}</p>
      <div className="rounded-xl border border-line bg-surface-2 p-5"><h2 className="text-lg font-bold">Keep your scholarship application together</h2><p className="mt-2 text-sm leading-6 text-ink-2">Providia can help you shortlist opportunities, prepare other documents and track what is still missing. You can use this free tool without an account.</p><Link href="/signup" onClick={()=>track("seo_reference_signup_click",{placement:"referee-tool",mode:kind})} className="mt-4 inline-flex min-h-11 items-center rounded-full bg-ink px-5 py-3 font-semibold text-ink-inverse">Create free account to continue</Link></div>
    </section>
    <style>{`@media print { body * { visibility: hidden !important; } [data-referee-preview], [data-referee-preview] * { visibility: visible !important; } [data-referee-preview] { position: absolute; top: 0; left: 0; width: 100%; border: 0 !important; box-shadow: none !important; background: white !important; color: black !important; } [data-referee-preview] * { color: black !important; } }`}</style>
  </div>;
}
