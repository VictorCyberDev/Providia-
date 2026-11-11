"use client";

import { useEffect, useState } from "react";
import { authHeader } from "@/lib/supabase/client";

type Level = { key: string; name: string; rank: number; tagline: string; earningsEnabled: boolean; leadershipEnabled: boolean; benefits: string[] };
type NextLevel = { key: string; name: string; rank: number; qauRequired: number; missionsRequired: number; plusRequired: number } | null;
type Mission = {
  id: string; key: string; name: string; description: string; objective: string; metric: string;
  target: number; actual: number; points: number; status: string; dueAt: string | null;
  signups: number; activations: number; plus: number; sequence?: number; skill?: string | null;
  personalValue?: string | null; evidenceRequirement?: string | null; unlockPreview?: string | null;
};
type Reward = { key: string; name: string; description: string; kind: string; fulfillment: string; unlocked: boolean; unlockLevel: string; metadata?: { guaranteed?: boolean } };
export type AmbassadorProgram = {
  applied: boolean; id?: string; status?: string; institution?: string; country?: string;
  currentLevel?: Level; nextLevel?: NextLevel;
  impact?: { signups: number; qualifiedActivations: number; plus: number; completedMissions: number; points: number };
  earnings?: { eligible: boolean; paidMinor: number; pendingMinor: number; currency: string };
  missions?: Mission[]; rewards?: Reward[]; onboarding?: { completedAt: string | null; activatedAt: string | null }; lastActivityAt?: string;
};

type MissionAction = (missionId: string, payload: { note?: string; link?: string; decision?: "verified" | "rejected" }) => Promise<void>;

const money = (minor = 0, currency = "NGN") => new Intl.NumberFormat("en-NG", { style: "currency", currency, maximumFractionDigits: 0 }).format(minor / 100);
const metricLabel = (s: string) => s.replace(/_/g, " ");
const autoVerified = (m: Mission) => (m.evidenceRequirement ?? "").toLowerCase().startsWith("automatically verified");

function MissionCard({ mission: m, adminPreview, busy, onSubmit, onReview }: { mission: Mission; adminPreview: boolean; busy: boolean; onSubmit?: MissionAction; onReview?: MissionAction }) {
  const [note,setNote] = useState("");
  const [link,setLink] = useState("");
  const submitted = m.status === "submitted";
  const automatic = autoVerified(m);
  return <article className="rounded-xl border border-line p-4">
    <div className="flex flex-wrap justify-between gap-3">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-accent-soft-ink">Mission {m.sequence || ""}</span>
      <span className="text-[11px] text-ink-3">+{m.points} pts</span>
    </div>
    <h4 className="mt-2 text-[16px] font-[680]">{m.name}</h4>
    <p className="mt-1 text-[13px] leading-5 text-ink-2">{m.description}</p>
    {m.skill && <div className="mt-3 rounded-lg bg-surface-2 p-3"><div className="text-[10px] font-semibold uppercase tracking-wide text-ink-3">Skill you build</div><div className="mt-1 text-[13px] font-semibold text-ink">{m.skill}</div>{m.personalValue && <p className="mt-1 text-[12px] leading-5 text-ink-2">{m.personalValue}</p>}</div>}
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-3">
      <span>{metricLabel(m.metric)} · {Number(m.actual)}/{Number(m.target)}</span>
      {m.dueAt && <span>Due {new Date(m.dueAt).toLocaleDateString()}</span>}
    </div>
    {m.unlockPreview && <div className="mt-2 text-[12px] text-accent-soft-ink"><strong>Next:</strong> {m.unlockPreview}</div>}

    {automatic && !submitted && <div className="mt-3 rounded-lg border border-accent/20 bg-accent-soft px-3 py-2 text-[12px] leading-5 text-accent-soft-ink">No proof upload needed. Providia tracks this mission automatically from verified activity.</div>}
    {submitted && <div className="mt-3 rounded-lg bg-surface-2 px-3 py-2 text-[12px] font-semibold text-ink-2">Submitted for verification · your next mission unlocks after approval.</div>}

    {!adminPreview && !automatic && !submitted && onSubmit && <div className="mt-4 border-t border-line pt-4">
      <label className="text-[12px] font-semibold text-ink">Submit evidence</label>
      {m.evidenceRequirement && <p className="mt-1 text-[11px] leading-5 text-ink-3">{m.evidenceRequirement}</p>}
      <textarea value={note} onChange={(e)=>setNote(e.target.value)} rows={3} placeholder="What did you do, who did it help, and what happened?" className="mt-2 w-full rounded-lg border border-line bg-bg px-3 py-2 text-[13px] outline-none focus:border-accent" />
      <input value={link} onChange={(e)=>setLink(e.target.value)} placeholder="Evidence link (optional)" className="mt-2 h-10 w-full rounded-lg border border-line bg-bg px-3 text-[13px] outline-none focus:border-accent" />
      <button type="button" disabled={busy || note.trim().length < 8} onClick={()=>void onSubmit(m.id,{note:note.trim(),link:link.trim()})} className="mt-2 rounded-lg bg-ink px-4 py-2 text-[12px] font-semibold text-ink-inverse disabled:opacity-40">{busy ? "Submitting…" : "Submit for verification"}</button>
    </div>}

    {adminPreview && submitted && onReview && <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
      <button type="button" disabled={busy} onClick={()=>void onReview(m.id,{decision:"verified"})} className="rounded-lg bg-accent px-4 py-2 text-[12px] font-semibold text-accent-ink disabled:opacity-40">Verify + unlock next</button>
      <button type="button" disabled={busy} onClick={()=>void onReview(m.id,{decision:"rejected",note:"Evidence needs revision."})} className="rounded-lg bg-surface-2 px-4 py-2 text-[12px] font-semibold text-ink disabled:opacity-40">Request revision</button>
    </div>}
  </article>;
}

export function AmbassadorJourneyView({ program, adminPreview = false, busyId = null, onSubmit, onReview }: { program: AmbassadorProgram; adminPreview?: boolean; busyId?: string | null; onSubmit?: MissionAction; onReview?: MissionAction }) {
  if (!program.applied || !program.currentLevel || !program.impact || !program.earnings) return null;
  const current = program.currentLevel;
  const next = program.nextLevel;
  const progress = next ? Math.min(100, Math.round(((program.impact.qualifiedActivations / Math.max(1, next.qauRequired)) + (program.impact.completedMissions / Math.max(1, next.missionsRequired || 1)) + (program.impact.plus / Math.max(1, next.plusRequired || 1))) / 3 * 100)) : 100;
  const activeMissions = (program.missions ?? []).filter((m) => m.status === "assigned" || m.status === "in_progress" || m.status === "submitted");
  const unlocked = (program.rewards ?? []).filter((r) => r.unlocked);
  const locked = (program.rewards ?? []).filter((r) => !r.unlocked);

  return <div className="flex flex-col gap-5">
    {adminPreview && <div className="rounded-xl border border-accent/30 bg-accent-soft px-4 py-3 text-[13px] font-semibold text-accent-soft-ink">Admin preview · this is the progressive program view this ambassador receives. Submitted evidence can be verified here; verification automatically unlocks the next mission.</div>}

    <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-1">
      <div className="p-6 md:p-8">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div><p className="text-[12px] font-semibold uppercase tracking-[.14em] text-accent-soft-ink">Your ambassador journey</p><h2 className="mt-2 text-[28px] font-[720] tracking-[-.03em]">{current.name}</h2><p className="mt-2 max-w-2xl text-[15px] leading-6 text-ink-2">{current.tagline}</p></div>
          <div className="rounded-xl bg-surface-2 px-4 py-3 text-right"><div className="text-[11px] uppercase tracking-wide text-ink-3">Impact points</div><div className="text-[25px] font-[720]">{program.impact.points}</div></div>
        </div>
        {next ? <div className="mt-6"><div className="flex justify-between gap-3 text-[13px]"><span className="font-semibold">Progress to {next.name}</span><span className="text-ink-3">{progress}%</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-accent" style={{ width: `${progress}%` }} /></div><div className="mt-3 grid gap-2 text-[12px] text-ink-2 sm:grid-cols-3"><span>{program.impact.qualifiedActivations}/{next.qauRequired} qualified activations</span><span>{program.impact.completedMissions}/{next.missionsRequired} missions</span><span>{program.impact.plus}/{next.plusRequired} Plus conversions</span></div></div> : <p className="mt-6 text-[14px] font-semibold text-accent-soft-ink">Top level reached · keep compounding impact and leadership.</p>}
      </div>
    </section>

    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[["Qualified activations", program.impact.qualifiedActivations], ["Attributed signups", program.impact.signups], ["Missions completed", program.impact.completedMissions], ["Plus conversions", program.impact.plus]].map(([label,value]) => <div key={String(label)} className="rounded-xl border border-line bg-surface p-4"><div className="text-[11px] uppercase tracking-wide text-ink-3">{label}</div><div className="mt-1 text-[24px] font-[700]">{Number(value).toLocaleString()}</div></div>)}</section>

    <section className="rounded-2xl border border-line bg-surface p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-[19px] font-[680]">Your current mission</h3><p className="mt-1 text-[13px] text-ink-3">One meaningful challenge at a time. Finish it, verify the result, then the next mission unlocks.</p></div><span className="rounded-full bg-surface-2 px-3 py-1 text-[12px] font-semibold">{activeMissions.length ? "1 active path" : "path complete"}</span></div>
      <div className="mt-4 grid gap-3">{activeMissions.slice(0,1).map((m) => <MissionCard key={m.id} mission={m} adminPreview={adminPreview} busy={busyId===m.id} onSubmit={onSubmit} onReview={onReview} />)}{activeMissions.length === 0 && <div className="rounded-xl bg-surface-2 p-4 text-[14px] text-ink-2">No active mission right now. If your last mission was just submitted, it is awaiting verification; otherwise your progressive path is complete.</div>}</div>
    </section>

    <section className="grid gap-4 lg:grid-cols-2">
      <div className="rounded-2xl border border-line bg-surface p-5 md:p-6"><p className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">Earnings</p><h3 className="mt-2 text-[20px] font-[680]">{program.earnings.eligible ? "Earnings unlocked" : "Build verified impact to unlock earnings"}</h3><p className="mt-2 text-[13px] leading-5 text-ink-2">{program.earnings.eligible ? "You can participate in approved commission campaigns. Earnings depend on attributable, valid outcomes and remain subject to program review." : "Raw clicks are not enough. Reach Operator level through qualified activations, completed missions and Plus impact."}</p>{program.earnings.eligible && <div className="mt-4 flex gap-6"><div><div className="text-[11px] text-ink-3">Paid</div><div className="font-semibold">{money(program.earnings.paidMinor,program.earnings.currency)}</div></div><div><div className="text-[11px] text-ink-3">Pending review</div><div className="font-semibold">{money(program.earnings.pendingMinor,program.earnings.currency)}</div></div></div>}</div>
      <div className="rounded-2xl border border-line bg-surface p-5 md:p-6"><p className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">Unlocked now</p><div className="mt-3 flex flex-col gap-3">{unlocked.slice(-4).map(r => <div key={r.key}><div className="text-[14px] font-semibold">{r.name}</div><div className="text-[12px] leading-5 text-ink-3">{r.description}</div></div>)}</div>{locked[0] && <div className="mt-4 rounded-xl bg-surface-2 p-3 text-[12px] text-ink-2"><strong>Next unlock:</strong> {locked[0].name} at {locked[0].unlockLevel.replace(/-/g," ")}.</div>}</div>
    </section>

    <p className="px-1 text-[12px] leading-5 text-ink-3">Career and industry benefits are opportunity access and priority consideration when matching Providia or partner inventory exists; they are not guaranteed placements.</p>
  </div>;
}

export function AmbassadorJourney({ adminId }: { adminId?: string }) {
  const [program,setProgram] = useState<AmbassadorProgram | null>(null);
  const [busyId,setBusyId] = useState<string | null>(null);
  const load = async () => { const headers=await authHeader(); const url=adminId?`/api/admin/ambassadors/${adminId}/program`:"/api/partners/ambassadors/program"; const res=await fetch(url,{headers}).catch(()=>null); if(!res?.ok)return; const body=await res.json() as {program?:AmbassadorProgram}; if(body.program?.applied)setProgram(body.program); };
  // load() awaits the network before it sets state; it never sets state synchronously inside the effect.
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
  useEffect(() => { void load(); },[adminId]);
  const submit: MissionAction = async (missionId,payload) => { setBusyId(missionId); try { const headers={...(await authHeader()),"Content-Type":"application/json"}; const res=await fetch("/api/partners/ambassadors/program",{method:"POST",headers,body:JSON.stringify({missionId,note:payload.note,link:payload.link})}); if(res.ok){const body=await res.json() as {program?:AmbassadorProgram}; if(body.program)setProgram(body.program);} } finally {setBusyId(null);} };
  const review: MissionAction = async (missionId,payload) => { if(!adminId||!payload.decision)return; setBusyId(missionId); try { const headers={...(await authHeader()),"Content-Type":"application/json"}; const res=await fetch(`/api/admin/ambassadors/${adminId}/program`,{method:"POST",headers,body:JSON.stringify({missionId,decision:payload.decision,note:payload.note??""})}); if(res.ok){const body=await res.json() as {program?:AmbassadorProgram}; if(body.program)setProgram(body.program);} } finally {setBusyId(null);} };
  if (!program) return null;
  return <AmbassadorJourneyView program={program} adminPreview={Boolean(adminId)} busyId={busyId} onSubmit={adminId?undefined:submit} onReview={adminId?review:undefined} />;
}
