"use client";
import { useMemo,useState,useEffect } from "react";
import { GLOBAL_INSTITUTIONS } from "@/data/institutions-global";
import { COUNTRY_GUIDES } from "@/lib/recommendation-seo";
import { track } from "@/lib/analytics";
import { RecommendationConversion } from "@/components/web/RecommendationConversion";

export function RecommendationTool(){
  const [country,setCountry]=useState("GH");
  const [school,setSchool]=useState("");
  const [student,setStudent]=useState("");
  const [referee,setReferee]=useState("");
  const [scholarship,setScholarship]=useState("");
  const [deadline,setDeadline]=useState("");
  const [achievement,setAchievement]=useState("");
  const [research,setResearch]=useState("");
  const [generated,setGenerated]=useState(false);
  const [copied,setCopied]=useState(false);
  useEffect(()=>{
    const qs=new URLSearchParams(window.location.search);
    const code=qs.get("country")?.toUpperCase();
    const selected=qs.get("school");
    if(code && COUNTRY_GUIDES.some(x=>x.code===code))setCountry(code);
    if(selected && selected.length<140)setSchool(selected);
  },[]);
  const countryName=COUNTRY_GUIDES.find(c=>c.code===country)?.name??"your country";
  const schools=useMemo(()=>GLOBAL_INSTITUTIONS.filter(x=>x.country===country),[country]);
  const safeName=student.trim()||"the applicant";
  const safeReferee=referee.trim()||"Professor / Dr.";
  const safeTarget=scholarship.trim()||"the scholarship programme";
  const brief=`UNOFFICIAL STUDENT BRIEFING — NOT A RECOMMENDATION OR UNIVERSITY-ISSUED DOCUMENT

Applicant: ${safeName}
University or institution (student-entered): ${school.trim()||"To be confirmed"}
Country: ${countryName}
Scholarship or programme: ${safeTarget}
Referee: ${safeReferee}
Submission deadline: ${deadline||"Check official application instructions"}

Evidence the referee may independently verify:
${achievement.trim()||"Add one factual project, achievement or supervised activity."}

Proposed study or research direction:
${research.trim()||"Describe the programme and why you are applying."}

CHECKLIST FOR THE STUDENT
[ ] Confirm the scholarship's current official reference instructions.
[ ] Ask the referee before naming them on any application.
[ ] Provide the genuine official portal link and exact deadline.
[ ] Share evidence only where accurate and consented to.
[ ] Let the referee decide what to write, sign and submit.
[ ] If formal letterhead is required, obtain it through the referee or university.

This is a planning aid only. It does not attest to qualifications or replace a real referee's independent endorsement.`;
  const email=`Subject: Reference request for ${safeTarget}

Dear ${safeReferee},

I hope you are well. I am preparing an application for ${safeTarget}${deadline?` (reference deadline: ${deadline})`:""} and wanted to ask whether you would be willing to serve as my referee.

${school.trim()?`I am applying as a student/alumnus associated with ${school.trim()}.`: "I can share my academic details and background for context."} ${achievement.trim()?`One experience you may remember is: ${achievement.trim()}`:"I can send you a concise summary of work we completed together."}

I would be grateful if you could provide your own independent assessment. I will send the programme's official requirements, submission link and any supporting documents you would find helpful. I understand if your schedule does not allow it.

Thank you for considering my request.

Best regards,
${safeName}`;
  const valid=student.trim().length>1 && referee.trim().length>1 && scholarship.trim().length>1;
  const prepare=()=>{if(!valid)return;setGenerated(true);setCopied(false);track("seo_recommendation_tool_complete",{country,school_selected:Boolean(school)});};
  const copy=async()=>{try{await navigator.clipboard.writeText(email);setCopied(true);track("seo_recommendation_copy",{country});}catch{setCopied(false);}};
  return <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
    <section className="rounded-2xl border border-line bg-surface p-5 sm:p-7" aria-label="Prepare a scholarship reference request">
      <h2 className="text-2xl font-bold">Prepare your referee request</h2>
      <p className="mt-2 text-sm leading-6 text-ink-2">No login or payment needed to preview the request. Your private draft stays in this browser; only non-personal event counts are tracked.</p>
      <div className="mt-6 grid gap-4">
        <label className="grid gap-1.5 text-sm font-semibold">Country
          <select className="min-h-11 rounded-lg border border-line bg-surface px-3" value={country} onChange={e=>{setCountry(e.target.value);setSchool("");setGenerated(false);}}>
            {COUNTRY_GUIDES.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">University (optional)
          <input list="recommended-schools" className="min-h-11 rounded-lg border border-line bg-surface px-3" value={school} onChange={e=>setSchool(e.target.value)} placeholder="Select or type your university"/>
          <datalist id="recommended-schools">{schools.map(s=><option key={s.id} value={s.institution}/>)}</datalist>
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Your name
          <input required className="min-h-11 rounded-lg border border-line bg-surface px-3" value={student} onChange={e=>setStudent(e.target.value)} placeholder="Your full name"/>
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Referee's title/name
          <input required className="min-h-11 rounded-lg border border-line bg-surface px-3" value={referee} onChange={e=>setReferee(e.target.value)} placeholder="e.g. Dr. A. Okeke"/>
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Scholarship or programme
          <input required className="min-h-11 rounded-lg border border-line bg-surface px-3" value={scholarship} onChange={e=>setScholarship(e.target.value)} placeholder="e.g. master's scholarship"/>
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Referee deadline (optional)
          <input type="date" className="min-h-11 rounded-lg border border-line bg-surface px-3" value={deadline} onChange={e=>setDeadline(e.target.value)}/>
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">One genuine achievement they observed
          <textarea rows={3} className="rounded-lg border border-line bg-surface p-3" value={achievement} onChange={e=>setAchievement(e.target.value)} placeholder="Describe a supervised project, role or specific contribution"/>
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">Your intended study or research
          <textarea rows={3} className="rounded-lg border border-line bg-surface p-3" value={research} onChange={e=>setResearch(e.target.value)} placeholder="Your academic goal and why this programme fits"/>
        </label>
        <button type="button" disabled={!valid} onClick={prepare} className="min-h-12 rounded-full bg-accent px-5 py-3 font-semibold text-white disabled:opacity-50">Generate free request and briefing</button>
      </div>
    </section>
    <div className="space-y-5">
      <div className="rounded-2xl border border-line bg-surface p-5 sm:p-7">
        <h2 className="text-xl font-bold">Your free preview</h2>
        {!generated?<p className="mt-3 text-sm text-ink-2">Fill in the form to create a personalized request email and printable briefing for your referee. Nothing here impersonates an institution or replaces a signed reference.</p>:<>
          <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-ink-3">Student request email — editable</p>
          <pre data-testid="referee-email" className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-surface-2 p-4 font-sans text-sm leading-6">{email}</pre>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" onClick={copy} className="min-h-11 rounded-full border border-line px-5 text-sm font-semibold">{copied?"Copied":"Copy email"}</button>
            <button type="button" onClick={()=>{track("seo_recommendation_print",{country});window.print();}} className="min-h-11 rounded-full border border-line px-5 text-sm font-semibold">Print / save briefing PDF</button>
          </div>
        </>}
      </div>
      {generated&&<article data-testid="referee-briefing" className="print-briefing rounded-2xl border border-line bg-surface p-5 sm:p-7">
        <h2 className="mb-2 text-xl font-bold">Referee briefing (unofficial)</h2>
        <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-6">{brief}</pre>
      </article>}
      <RecommendationConversion surface="free-tool" country={country} school={school} label="Organize my scholarship applications"/>
    </div>
    <style jsx global>{`@media print {header,footer,nav,button,section,form,aside { display:none!important;} body{background:white!important;color:black!important;} .print-briefing{display:block!important;position:static!important;border:0!important;box-shadow:none!important;} .print-briefing *{color:black!important;} }`}</style>
  </div>;
}
