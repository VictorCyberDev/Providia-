"use client";
import Link from "next/link";
import { Bell } from "lucide-react";
import { InstallCard } from "@/components/shell/InstallApp";
import { TrialCard } from "@/components/plan/TrialOffer";
import { RadarCard } from "@/components/intel/RadarCard";
import { useRadar } from "@/components/intel/useIntel";
import { ApplicationsList, ChangesList, DeadlineList, FitsList, GapsList, GoalCard, JourneyStrip, LearningCard, ProofList, TodayTeaser } from "@/components/twin/modules";
import { NextActionCard } from "@/components/twin/next";
import { useTwin } from "@/components/twin/useTwin";
import { ProfileNudge, WorkspaceLinks } from "@/components/twin/workspace";
import { DEMO_TODAY } from "@/data";
import { formatDate } from "@/lib/format";
import type { TwinServerPayload } from "@/lib/twin/payload";
import { useStore, type State } from "@/lib/store";
import { LargeTitle } from "./LargeTitle";
import { HomeSkeleton } from "./HomeSkeleton";
import { useFirstLoad } from "./useSessionOnce";
import { tzFor } from "./derive";

const selUser = (s: State) => s.user;
const selCountry = (s: State) => s.profile.country;
const selUnread = (s: State) => s.notices.reduce((n, x) => n + (x.read ? 0 : 1), 0);

function greeting(country: string): string {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: tzFor(country) ?? "UTC" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/**
 * Mission Control: the signed-in home, read as ONE product (Find, Understand, Qualify, Prepare, Learn, Prove, Apply, Advance).
 * It answers where you are, where you are going, what you have, what is missing, what to do next and why, what you have proven,
 * which opportunities fit, and what changed. Every module is a section of the Career Twin (src/domain/twin), assembled from the
 * server's read models for the signed-in learner and the saved items, applications, vault and profile on this device. Empty and
 * unavailable states are written from real state and say why. Scholarship matching, Radar, saved items (in Deadlines and Applications),
 * routines (under Your workspace), reminders (the bell) and the profile nudge are all still here.
 */
export function HomeView({ server }: { server: TwinServerPayload }) {
  const user = useStore(selUser);
  const country = useStore(selCountry);
  const unread = useStore(selUnread);
  const loading = useFirstLoad("home");
  const radar = useRadar();
  const twin = useTwin(server);
  const blocked = twin.profile.data.blockers.length > 0;

  if (loading) return <HomeSkeleton />;

  const first = (user?.fullName ?? "").split(" ")[0] || "there";
  const dateLine = formatDate(DEMO_TODAY, { weekday: "long", day: "numeric", month: "long" }).replace(/^(\w+) /, "$1, ");

  return (
    <div className="mx-auto max-w-[1120px]" data-testid="mission-control">
      <LargeTitle
        eyebrow={dateLine}
        title={`${greeting(country)}, ${first}`}
        actions={
          <Link href="/app/notifications" aria-label={unread ? `Notifications, ${unread} new` : "Notifications"} className="pv-press relative grid size-11 place-items-center rounded-full text-ink hover:bg-surface-2 lg:hidden">
            <Bell aria-hidden className="size-[22px]" strokeWidth={1.8} />
            {unread > 0 && <span aria-hidden className="absolute right-[11px] top-[10px] size-2 rounded-full bg-danger ring-2 ring-bg" />}
          </Link>
        }
      />

      <div className="mt-2 grid grid-cols-1 gap-10 lg:mt-4 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-14">
        <div className="flex min-w-0 flex-col gap-10">
          <InstallCard />
          <TrialCard />
          <JourneyStrip state={twin.journey} />
          <div className="pv-enter">
            <NextActionCard next={twin.next} />
          </div>
          <DeadlineList state={twin.deadlines} />
          <div className="grid gap-10 md:grid-cols-2 md:items-start md:gap-6">
            <GoalCard state={twin.goal} account={twin.account} />
            <LearningCard state={twin.learning} account={twin.account} />
          </div>
          <ApplicationsList state={twin.applications} />
          <div className="flex flex-col gap-6">
            {!blocked && radar[0] && <RadarCard top={radar[0]} />}
            <FitsList state={twin.fits} />
          </div>
          <div className="grid gap-10 md:grid-cols-2 md:items-start md:gap-6">
            <GapsList state={twin.gaps} />
            <ProofList state={twin.proof} now={twin.generatedAt} />
          </div>
          <p className="pv-meta px-1">
            This page is assembled from what you and Providia have recorded. It never estimates your chance of being hired or selected.{" "}
            <Link href="/app/twin" className="font-[600] text-accent-soft-ink hover:underline">
              See the full picture and its sources
            </Link>
          </p>
        </div>

        <aside aria-label="At a glance" className="flex flex-col gap-8">
          <ChangesList state={twin.changes} />
          <TodayTeaser state={twin.todayEdition} />
          <ProfileNudge profile={twin.profile.data} />
          <WorkspaceLinks />
        </aside>
      </div>
    </div>
  );
}
