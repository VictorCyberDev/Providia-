"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Badge, type Tone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/Field";
import { Skeleton, StateView } from "@/components/ui/States";
import type { ProgressView } from "@/lib/launch/interview-service";
import { launchCall, statusText } from "./api";

export interface HubRole {
  id: string;
  name: string;
  questions: number;
}

const DIRECTION: Record<string, { text: string; tone: Tone }> = {
  improving: { text: "Improving", tone: "success" },
  steady: { text: "Steady", tone: "neutral" },
  declining: { text: "Declining", tone: "warning" },
  "not-enough-data": { text: "Not enough answers yet", tone: "outline" },
};

/** Start a practice session and see improvement per competency. Coverage of expected points; never skill evidence. */
export function InterviewHub({ roles, initialRole, opportunity }: { roles: HubRole[]; initialRole: string; opportunity: string | null }) {
  const router = useRouter();
  const [kind, setKind] = useState<string>(initialRole && roles.some((r) => r.id === initialRole) ? initialRole : "behavioural");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<ProgressView | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let off = false;
    void launchCall<{ progress: ProgressView }>("/api/launch/interviews/progress").then((r) => {
      if (off) return;
      if (r.ok && r.data) {
        setProgress(r.data.progress);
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

  const start = async () => {
    setBusy(true);
    setError(null);
    const body = kind === "behavioural" || kind === "scholarship" ? { set: kind, ...(opportunity ? { opportunitySlug: opportunity } : {}) } : { roleId: kind, ...(opportunity ? { opportunitySlug: opportunity } : {}) };
    const r = await launchCall<{ session: { id: string } }>("/api/launch/interviews/sessions", { method: "POST", body });
    if (!r.ok || !r.data) {
      setBusy(false);
      return setError(statusText(r.status, r.data));
    }
    router.push(`/app/launch/interviews/${r.data.session.id}`);
  };

  return (
    <div className="space-y-10" data-testid="interview-hub">
      <section aria-labelledby="start-title" className="rounded-lg bg-surface p-5 shadow-1 sm:p-6">
        <h2 id="start-title" className="text-[18px] font-[680] text-ink">Start a practice interview</h2>
        <p className="mt-1 text-[14px] leading-5 text-ink-3">A role plan draws its questions from what that role asks for, then adds two questions every interviewer asks about how you work. Practice is for you: it shows how much of what a strong answer includes you covered, and it never changes your skills or your Passport.</p>
        <div className="mt-4 max-w-md">
          <SelectField label="What are you practising for?" value={kind} onChange={(e) => setKind(e.target.value)}>
            <optgroup label="Interview types">
              <option value="behavioural">Behavioural questions (any job or programme)</option>
              <option value="scholarship">Scholarship and admissions interview</option>
            </optgroup>
            <optgroup label="Roles">
              {roles.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </optgroup>
          </SelectField>
        </div>
        {opportunity && <p className="mt-2 text-[13px] text-ink-3">Practising for the opportunity you opened. The questions come from the role or set above; they are not copied from that employer.</p>}
        {error && <p role="alert" className="mt-3 text-[14px] text-danger">{error}</p>}
        <div className="mt-4">
          <Button onClick={() => void start()} loading={busy}>Start</Button>
        </div>
      </section>

      <section aria-labelledby="progress-title" className="space-y-3">
        <h2 id="progress-title" className="text-[18px] font-[680] text-ink">Your improvement</h2>
        {state === "loading" && <Skeleton className="h-24" />}
        {state === "error" && <StateView tone="warning" compact title="Your practice history could not be loaded" body={msg} />}
        {state === "ready" && progress && (
          progress.trends.length === 0 ? (
            <p className="text-[15px] leading-6 text-ink-3">No answers yet, so there is nothing to compare. After your first session this shows, for each area, how your coverage changes over time. With fewer than two answers in an area it says “not enough answers yet” rather than guessing.</p>
          ) : (
            <ul className="space-y-2">
              {progress.trends.map((t) => (
                <li key={t.competency} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface p-4 shadow-1" data-testid="trend-row">
                  <div className="min-w-0">
                    <p className="text-[15px] font-[600] text-ink">{t.label}</p>
                    <p className="text-[13px] leading-5 text-ink-3">{t.points} answer{t.points === 1 ? "" : "s"} · recent coverage {t.latest === null ? "unknown" : `${Math.round(t.latest * 100)}%`}{t.delta !== null ? ` · ${t.delta >= 0 ? "+" : ""}${Math.round(t.delta * 100)} points vs before` : ""}</p>
                  </div>
                  <div className="flex gap-2">
                    {t.weak && <Badge tone="warning">Worth practising</Badge>}
                    <Badge tone={DIRECTION[t.direction]!.tone}>{DIRECTION[t.direction]!.text}</Badge>
                  </div>
                </li>
              ))}
            </ul>
          )
        )}
        {state === "ready" && progress && progress.recentSessions.length > 0 && (
          <div>
            <h3 className="mt-4 text-[15px] font-[650] text-ink">Recent sessions</h3>
            <ul className="mt-2 space-y-2">
              {progress.recentSessions.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface p-3 shadow-1">
                  <span className="text-[14px] text-ink-2">{new Date(s.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })} · {s.answered} of {s.total} answered · {s.status}</span>
                  <Link href={`/app/launch/interviews/${s.id}`} className="text-[14px] font-[600] text-accent-soft-ink underline">{s.status === "active" ? "Continue" : "Review"}</Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
