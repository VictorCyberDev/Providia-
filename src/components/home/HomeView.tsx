"use client";
import Link from "next/link";
import { Bell, ChevronDown } from "lucide-react";
import { InstallCard } from "@/components/shell/InstallApp";
import { TrialCard, useTrialCardWanted } from "@/components/plan/TrialOffer";
import { RadarCard } from "@/components/intel/RadarCard";
import { useRadar } from "@/components/intel/useIntel";
import { DeadlineList, FitsList } from "@/components/twin/modules";
import { NextActionCard } from "@/components/twin/next";
import { UpgradeNudge } from "@/components/plus/UpgradeNudge";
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

/** One banner at a time: the trial offer when it applies, otherwise the install prompt. Both are dismissible and come back rarely. */
function HomeBanner() {
  const trial = useTrialCardWanted();
  return trial ? <TrialCard /> : <InstallCard />;
}

/**
 * Home. Two levels, as little on the first as possible (docs/UX_SIMPLIFICATION_PLAN.md):
 *   Level 1  one next step, what closes soon (3), and the top opportunity (the radar). At most one banner above them.
 *   Level 2  one labelled disclosure with everything else, and the link to the full Career Twin picture.
 * Goal, learning, gaps, proof, applications, what changed and Today live on their own pages and on /app/twin; they are not repeated here.
 * Reminders are the bell. The next step is still chosen by the Career Twin rule, so nothing about how it is chosen changed.
 */
export function HomeView({ server }: { server: TwinServerPayload }) {
  const user = useStore(selUser);
  const country = useStore(selCountry);
  const unread = useStore(selUnread);
  const loading = useFirstLoad("home");
  const twin = useTwin(server);
  const radar = useRadar();
  const blocked = twin.profile.data.blockers.length > 0;

  if (loading) return <HomeSkeleton />;

  const first = (user?.fullName ?? "").split(" ")[0] || "there";
  const dateLine = formatDate(DEMO_TODAY, { weekday: "long", day: "numeric", month: "long" }).replace(/^(\w+) /, "$1, ");

  return (
    <div className="mx-auto max-w-[760px]" data-testid="mission-control">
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

      <div className="mt-2 flex flex-col gap-8 lg:mt-4">
        <HomeBanner />
        <div className="pv-enter">
          <NextActionCard next={twin.next} />
        </div>
        <DeadlineList state={twin.deadlines} limit={3} />
        {/* One opportunities block: the radar's top opportunity (fit, priority and one next action). Without a match, the matches block says what is missing. */}
        {!blocked && radar[0] ? <RadarCard top={radar[0]} /> : <FitsList state={twin.fits} limit={3} />}
        {!blocked && radar.length > 3 && <UpgradeNudge surface="home_more_matches" context="radar" title={`Providia found ${radar.length} opportunities that fit you`} body="Plus keeps ranking and watching all of them for you and tells you when one changes." />}

        <details className="group rounded-xl bg-surface shadow-1" data-testid="home-more">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 text-[16px] font-[650] text-ink [&::-webkit-details-marker]:hidden">
            <span>
              More from Providia
              <span className="pv-meta block font-normal">Applications, vault, passport, proof, interview practice and more</span>
            </span>
            <ChevronDown aria-hidden className="size-5 shrink-0 text-ink-3 transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <div className="flex flex-col gap-6 border-t border-line px-3 pb-4 pt-3 sm:px-5">
            <ProfileNudge profile={twin.profile.data} />
            <WorkspaceLinks />
          </div>
        </details>

        <p className="pv-meta px-1">
          Your goal, learning, gaps, proof and what changed are on{" "}
          <Link href="/app/twin" className="font-[600] text-accent-soft-ink hover:underline">
            your full picture
          </Link>
          . Providia never estimates your chance of being hired or selected.
        </p>
      </div>
    </div>
  );
}
