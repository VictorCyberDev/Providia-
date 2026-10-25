"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, type Tone } from "@/components/ui/Badge";
import { Skeleton, StateView } from "@/components/ui/States";
import { STATE_LABEL, STATE_MEANS, type SkillEvidenceStates } from "@/domain/mastery/states";
import { masteryCall, statusText, type SubmissionViewData } from "./api";

export interface TaskSummary { kind: "assessment" | "simulation" | "project"; id: string; title: string; summary: string; skills: string[]; minutes: number; reviewer: boolean }
interface Proof { states: SkillEvidenceStates[]; submissions: SubmissionViewData[]; passportItems: Array<{ key: string; label: string; value: string; href: string; note: string }> }

const KIND_LABEL = { assessment: "Assessment", simulation: "Work simulation", project: "Project" } as const;
const hrefFor = (t: TaskSummary) => `/app/proof/${t.kind === "assessment" ? "assessments" : t.kind === "simulation" ? "simulations" : "projects"}/${t.id}`;
const TONE: Record<SubmissionViewData["status"], Tone> = { accepted: "success", needs_revision: "warning", pending_review: "info", rejected: "danger", evaluating: "neutral" };
const STATUS_LABEL: Record<SubmissionViewData["status"], string> = { accepted: "Accepted", needs_revision: "Needs revision", pending_review: "Waiting for a reviewer", rejected: "Not accepted", evaluating: "Evaluating" };

export function ProofHub({ tasks }: { tasks: TaskSummary[] }) {
  const [data, setData] = useState<Proof | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let off = false;
    void masteryCall<Proof>("/api/mastery/proof").then((r) => {
      if (off) return;
      if (r.ok && r.data) {
        setData(r.data);
        setState("ready");
      } else {
        setMsg(statusText(r.status, r.data));
        setState("error");
      }
    });
    return () => {
      off = true;
    };
  }, []);

  const bySkill = new Map((data?.states ?? []).map((s) => [s.skill, s]));
  const taskSkills = [...new Set(tasks.flatMap((t) => t.skills))].sort();

  return (
    <div className="space-y-8" data-testid="proof-hub">
      <section aria-labelledby="states-title" className="space-y-3">
        <h2 id="states-title" className="text-[17px] font-[650] text-ink">Your evidence, skill by skill</h2>
        <p className="text-[14px] leading-5 text-ink-3">Each skill shows exactly which kinds of evidence you have. Having one kind never implies another, and no evidence is shown as unknown, not as a failure.</p>
        {state === "loading" && <Skeleton className="h-24" />}
        {state === "error" && <StateView tone="warning" title="Your evidence could not be loaded" body={msg} compact />}
        {state === "ready" && (
          <ul className="space-y-2">
            {taskSkills.map((skill) => {
              const s = bySkill.get(skill);
              return (
                <li key={skill} className="rounded-lg bg-surface p-4 shadow-1">
                  <p className="text-[15px] font-[600] text-ink">{skill}</p>
                  {s && s.states.length ? (
                    <ul className="mt-2 flex flex-wrap gap-2">{s.states.map((x) => <li key={x} title={STATE_MEANS[x]}><Badge tone={x === "assessed" || x === "course-completed" || x === "self-declared" ? "neutral" : "success"}>{STATE_LABEL[x]}</Badge></li>)}</ul>
                  ) : (
                    <p className="mt-1 text-[14px] text-ink-3">No evidence recorded yet.</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="tasks-title" className="space-y-3">
        <h2 id="tasks-title" className="text-[17px] font-[650] text-ink">Show what you can do</h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {tasks.map((t) => (
            <li key={`${t.kind}-${t.id}`} className="rounded-lg bg-surface p-4 shadow-1">
              <div className="flex flex-wrap items-center gap-2"><Badge tone="outline">{KIND_LABEL[t.kind]}</Badge><span className="text-[13px] text-ink-3">about {t.minutes} min</span>{t.reviewer && <Badge tone="info">Reviewed by a person</Badge>}</div>
              <h3 className="mt-2 text-[16px] font-[650] leading-6 text-ink"><Link href={hrefFor(t)} className="underline-offset-4 hover:underline">{t.title}</Link></h3>
              <p className="mt-1 text-[14px] leading-5 text-ink-3">{t.summary}</p>
            </li>
          ))}
        </ul>
      </section>

      {state === "ready" && data && data.submissions.length > 0 && (
        <section aria-labelledby="subs-title" className="space-y-3">
          <h2 id="subs-title" className="text-[17px] font-[650] text-ink">Your submissions</h2>
          <ul className="space-y-2">
            {data.submissions.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-surface p-4 shadow-1">
                <Link href={`/app/proof/submissions/${s.id}`} className="min-w-0 flex-1 text-[15px] font-[600] text-ink underline-offset-4 hover:underline">{s.title} <span className="font-normal text-ink-3">· revision {s.revisionNo}</span></Link>
                <Badge tone={TONE[s.status]}>{STATUS_LABEL[s.status]}</Badge>
              </li>
            ))}
          </ul>
        </section>
      )}

      {state === "ready" && data && data.passportItems.length > 0 && (
        <section aria-labelledby="passport-title" className="space-y-3">
          <h2 id="passport-title" className="text-[17px] font-[650] text-ink">Accepted artifacts in your Passport</h2>
          <ul className="space-y-2">{data.passportItems.map((p) => <li key={p.key} className="rounded-lg bg-surface p-4 shadow-1"><Link href={p.href} className="text-[15px] font-[600] text-ink underline-offset-4 hover:underline">{p.label}</Link><p className="text-[14px] text-ink-2">{p.value}</p><p className="text-[13px] leading-5 text-ink-3">{p.note}</p></li>)}</ul>
        </section>
      )}
    </div>
  );
}
