"use client";
import Link from "next/link";
import { Section } from "@/components/ui/Section";
import { ApplicationsList, ChangesList, DeadlineList, FitsList, GapsList, GoalCard, JourneyStrip, LearningCard, ProofList, TodayTeaser, UnknownsList } from "./modules";
import { NextActionCard, PrecedenceTable } from "./next";
import { useTwin } from "./useTwin";
import type { TwinServerPayload } from "@/lib/twin/payload";
import { SourceNote } from "@/components/ui/SourceNote";
import { RadarCard } from "@/components/intel/RadarCard";
import { useRadar } from "@/components/intel/useIntel";

/**
 * The Career Twin page: Home's picture, expanded. Every section shows its source and the reason it says what it says; what is still
 * unknown is listed rather than filled in; and the rule that chooses the next step is written out so it can be read and challenged.
 */
export function TwinView({ server }: { server: TwinServerPayload }) {
  const twin = useTwin(server);
  const radar = useRadar();
  const blocked = twin.profile.data.blockers.length > 0;
  return (
    <div className="flex flex-col gap-10 pb-6" data-testid="twin-view" data-account={twin.account}>
      <JourneyStrip state={twin.journey} detail />
      <NextActionCard next={twin.next} detail />
      <GoalCard state={twin.goal} account={twin.account} detail />
      <GapsList state={twin.gaps} limit={5} detail />
      <ProofList state={twin.proof} now={twin.generatedAt} limit={8} detail />
      <LearningCard state={twin.learning} account={twin.account} detail />
      {!blocked && radar[0] && <RadarCard top={radar[0]} />}
      <FitsList state={twin.fits} detail />
      <ApplicationsList state={twin.applications} detail />
      <DeadlineList state={twin.deadlines} detail />
      <UnknownsList state={twin.unknowns} detail />
      <ChangesList state={twin.changes} detail />
      <TodayTeaser state={twin.todayEdition} detail />
      <div id="how" className="scroll-mt-24">
        <Section id="how-it-works" title="How your next step is chosen" note={<>One step is chosen from every module by a fixed order. <SourceNote label="how Providia picks your next step" /></>}>
          <PrecedenceTable />
          <p className="pv-meta mt-4">
            Within a step: anything urgent first, then the nearest closing date (an unstated date counts as last, never as far away), then the module’s own order. The reasons shown with each step come from the module that proposed it.
            Providia never submits anything for you and never turns a claim into proof.
          </p>
        </Section>
      </div>
      <p className="pv-meta px-1">
        <Link href="/app" className="font-[600] text-accent-soft-ink hover:underline">
          Back to Home
        </Link>
      </p>
    </div>
  );
}
