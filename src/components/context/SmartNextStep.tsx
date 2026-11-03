"use client";
import { useMemo } from "react";
import { ArrowRight, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { bestMatches } from "@/components/home/derive";
import { getOpportunity } from "@/data";
import { nextStepFor } from "@/lib/context-bridge";
import { useStore, type State } from "@/lib/store";
import Link from "next/link";
import { shouldRevealCareer } from "@/domain/actions/learning";
import { EducationCountryPrompt } from "./EducationCountryPrompt";

const selProfile = (s: State) => s.profile;
const selSaved = (s: State) => s.saved;
const selApps = (s: State) => s.applications;
const selVault = (s: State) => s.vault;
const selCv = (s: State) => s.cv;
const selLetters = (s: State) => s.letters;
const selHidden = (s: State) => s.hidden;

/**
 * Home's one answer to "what should I do now?" (SMART_HOME_V1). The decision is made by the Next Best Action engine
 * (src/domain/actions/nba.ts); this component only renders it. The student never needs to know which tool will open.
 */
export function SmartNextStep() {
  const profile = useStore(selProfile);
  const saved = useStore(selSaved);
  const applications = useStore(selApps);
  const vault = useStore(selVault);
  const cv = useStore(selCv);
  const letters = useStore(selLetters);
  const hidden = useStore(selHidden);

  const { next } = useMemo(() => {
    const top = profile.country && profile.level ? bestMatches(profile, false, hidden)[0] : undefined;
    return nextStepFor({ profile, saved, applications, vault, cv, letters }, getOpportunity, top ? { oppId: top.o.id, title: top.o.title, pct: top.match.score ?? 0 } : null);
  }, [profile, saved, applications, vault, cv, letters, hidden]);

  return (
    <div className="space-y-3">
      <EducationCountryPrompt />
      <section aria-labelledby="smart-next-title" className="rounded-xl bg-surface p-5 shadow-1 sm:p-6" data-testid="smart-next-step" data-kind={next.kind}>
        <p className="pv-eyebrow">{next.urgent ? "Do this soon" : "What to do now"}</p>
        <h2 id="smart-next-title" className="mt-1.5 text-[22px] font-[720] leading-7 tracking-[-0.02em] text-ink">{next.title}</h2>
        <p className="mt-1.5 text-[15px] leading-6 text-ink-2">{next.explanation}</p>
        <div className="mt-4">
          {next.external ? (
            <a href={next.route} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-accent px-5 text-[15px] font-semibold text-on-accent max-sm:w-full">
              Continue on the official website <ExternalLink aria-hidden className="size-4" />
            </a>
          ) : (
            <Button href={next.route} size="md" iconRight={<ArrowRight aria-hidden className="size-4" />} className="max-sm:w-full">
              {next.kind === "requirement" ? "Continue" : next.kind === "complete_profile" ? "Add it now" : next.kind === "continue_saved" ? "Start application" : next.kind === "review_match" ? "Review it" : "Open"}
            </Button>
          )}
        </div>
      </section>
      {shouldRevealCareer({ saved: saved.length, applications: applications.length }) && (
        <p className="px-1 text-[14px] text-ink-3">Thinking beyond this application? <Link href="/app/career" className="font-semibold text-accent-soft-ink underline">See your career plan</Link></p>
      )}
    </div>
  );
}
