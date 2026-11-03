"use client";
import { useMemo, useState } from "react";
import { Check, ExternalLink, FileText } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { StateView } from "@/components/ui/States";
import { getOpportunity } from "@/data";
import { transcriptGuidance } from "@/domain/transcript/guidance";
import { resolveForApplication } from "@/lib/context-bridge";
import { trackProduct } from "@/lib/product-events";
import { actions, setState, useHydrated, useStore, type State } from "@/lib/store";

const selProfile = (s: State) => s.profile;
const selApps = (s: State) => s.applications;
const selSaved = (s: State) => s.saved;
const selVault = (s: State) => s.vault;
const selCv = (s: State) => s.cv;
const selLetters = (s: State) => s.letters;

/**
 * Transcript Assistant: reached from the application's "Get your transcript" step, never from a Tools list.
 * It says what this application needs, who must send it, whether an upload is enough, and what to do next for
 * the student's own institution (or country, or a safe generic fallback). It does not mark anything "official"
 * on the student's behalf, and it never submits anything.
 */
export function TranscriptAssistant({ appId }: { appId: string }) {
  const hydrated = useHydrated();
  const profile = useStore(selProfile);
  const apps = useStore(selApps);
  const saved = useStore(selSaved);
  const vault = useStore(selVault);
  const cv = useStore(selCv);
  const letters = useStore(selLetters);
  const app = apps.find((a) => a.id === appId);
  const opp = app ? getOpportunity(app.oppId) : undefined;
  const [inst, setInst] = useState(profile.institution);

  const guidance = useMemo(() => transcriptGuidance({ country: profile.country, institutionName: profile.institution, ...(opp?.transcriptPolicy ? { policy: opp.transcriptPolicy } : {}) }), [profile.country, profile.institution, opp]);
  const status = useMemo(() => {
    if (!app || !opp) return null;
    return resolveForApplication({ profile, saved, applications: apps, vault, cv, letters }, opp, app).find((r) => r.requirement.type === "academic_transcript") ?? null;
  }, [app, opp, profile, saved, apps, vault, cv, letters]);

  if (!hydrated) return <div className="mx-auto max-w-xl" aria-busy="true" aria-label="Loading" />;
  if (!app || !opp) {
    return <StateView title="We could not find that application" body="It may have been removed on another device." action={<Button href="/app/applications" size="md">See your applications</Button>} />;
  }

  const mark = (key: "transcript:requested" | "transcript:delivered") => {
    actions.updateApplication(app.id, (a) => ({ ...a, checklist: { ...a.checklist, [key]: true } }));
    trackProduct("requirement_completed", { type: "academic_transcript", step: key === "transcript:requested" ? "requested" : "delivered" });
  };
  const requested = Boolean(app.checklist["transcript:requested"]);
  const delivered = Boolean(app.checklist["transcript:delivered"]);

  return (
    <div className="mx-auto max-w-xl space-y-5" data-testid="transcript-assistant">
      <header>
        <p className="pv-eyebrow">{opp.shortTitle}</p>
        <h1 className="mt-1 text-[28px] font-[720] leading-8 tracking-[-0.025em] text-ink">{guidance.heading}</h1>
        <p className="mt-2 text-[15px] leading-6 text-ink-2">{guidance.need}</p>
      </header>

      {status?.status === "satisfied" && (
        <p role="status" className="flex items-start gap-2 rounded-lg bg-accent-soft p-3 text-[14px] leading-5 text-accent-soft-ink">
          <Check aria-hidden className="mt-0.5 size-4 shrink-0" /> {status.reason}
        </p>
      )}

      <section aria-labelledby="studied-at" className="rounded-xl bg-surface p-5 shadow-1">
        <h2 id="studied-at" className="text-[15px] font-[650] text-ink">You studied at</h2>
        <form
          className="mt-2 flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setState((s) => ({ ...s, profile: { ...s.profile, institution: inst.trim() } }));
          }}
        >
          <div className="flex-1">
            <TextField label="Your school or university" hideLabel value={inst} onChange={(e) => setInst(e.target.value)} placeholder="Name of your institution" autoComplete="organization" />
          </div>
          <Button type="submit" size="md" variant="secondary" disabled={inst.trim() === profile.institution}>Save</Button>
        </form>
        {guidance.basis !== "institution" && <p className="mt-2 text-[13px] leading-5 text-ink-3">We do not have instructions for this institution yet, so this is general guidance for your country.</p>}
      </section>

      <section aria-labelledby="what-to-do" className="rounded-xl bg-surface p-5 shadow-1">
        <h2 id="what-to-do" className="text-[15px] font-[650] text-ink">What to do</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-[15px] leading-6 text-ink-2">
          {guidance.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        {guidance.links.length > 0 && (
          <ul className="mt-3 space-y-1">
            {guidance.links.map((l) => (
              <li key={l.url}>
                <a href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-[14px] font-semibold text-accent-soft-ink hover:underline">
                  {l.label} <ExternalLink aria-hidden className="size-3.5" />
                </a>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-[13px] leading-5 text-ink-3">{guidance.caveat}</p>
        {guidance.policySource && <p className="mt-1 text-[12px] text-ink-3">Source: {guidance.policySource.name}{guidance.policySource.checkedAt ? `, checked ${guidance.policySource.checkedAt}` : ""}.</p>}
        {opp.officialUrl && (
          <p className="mt-1 text-[13px] leading-5">
            <a href={opp.officialUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent-soft-ink underline">{guidance.unverified ? "View official requirement" : "View official source"}</a>
          </p>
        )}
      </section>

      {guidance.extras.length > 0 && (
        <section aria-labelledby="then" className="rounded-xl bg-surface p-5 shadow-1">
          <h2 id="then" className="text-[15px] font-[650] text-ink">Then</h2>
          <ul className="mt-2 space-y-2 text-[15px] leading-6 text-ink-2">
            {guidance.extras.map((x) => (
              <li key={x.kind}>{x.text}</li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        {guidance.institutionMustSend ? (
          delivered ? (
            <p role="status" className="text-[14px] text-ink-2">Marked as received by the funder.</p>
          ) : requested ? (
            <Button size="md" variant="secondary" onClick={() => mark("transcript:delivered")}>The funder has received it</Button>
          ) : (
            <Button size="md" onClick={() => mark("transcript:requested")}>I have asked my school to send it</Button>
          )
        ) : (
          <Button size="md" href={`/app/vault?add=transcript&app=${app.id}`} icon={<FileText aria-hidden className="size-4" />}>{guidance.uploadEnough === false ? "Add the copy you receive" : "Add your transcript"}</Button>
        )}
        <Button size="md" variant="quiet" href={`/app/applications/${app.id}`}>Back to your application</Button>
      </div>
    </div>
  );
}
