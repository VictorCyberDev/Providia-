"use client";
import Link from "next/link";
import { Bell } from "lucide-react";
import { InstallCard } from "@/components/shell/InstallApp";
import { TrialCard, useTrialCardWanted } from "@/components/plan/TrialOffer";
import { HOME_LINKS } from "@/components/shell/nav";
import { RadarCard } from "@/components/intel/RadarCard";
import { useRadar } from "@/components/intel/useIntel";
import { DeadlineList, FitsList } from "@/components/twin/modules";
import { NextActionCard } from "@/components/twin/next";
import { UpgradeNudge } from "@/components/plus/UpgradeNudge";
import { useTwin } from "@/components/twin/useTwin";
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

function HomeBanner() {
  const trial = useTrialCardWanted();
  return trial ? <TrialCard /> : <InstallCard />;
}

/**
 * Home is a decision surface, not a product directory.
 * It answers three questions only: what should I do next, what is closing soon,
 * and which opportunity is strongest right now. Advanced tools appear contextually
 * in Opportunities, Learn, Career and Me instead of being dumped into Home.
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
          <Link href="/app/notifications" aria-label={unread ? `Notifications, ${unread} new` : "Notifications"} className="pv-press relative grid size-11 place-items-center rounded-full text-ink hover:bg-surface-2">
            <Bell aria-hidden className="size-[22px]" strokeWidth={1.8} />
            {unread > 0 && <span aria-hidden className="absolute right-[11px] top-[10px] size-2 rounded-full bg-danger ring-2 ring-bg" />}
          </Link>
        }
      />

      <p className="mt-1 text-[15px] leading-6 text-ink-3">Start with the next useful step. Providia will surface other tools when you need them.</p>

      <div className="mt-5 flex flex-col gap-8 lg:mt-6">
        <HomeBanner />
        <section aria-labelledby="next-step-title" className="space-y-3">
          <h2 id="next-step-title" className="pv-eyebrow px-1">Your next step</h2>
          <div className="pv-enter">
            <NextActionCard next={twin.next} />
          </div>
        </section>

        <section aria-labelledby="closing-title" className="space-y-3">
          <h2 id="closing-title" className="pv-eyebrow px-1">Closing soon</h2>
          <DeadlineList state={twin.deadlines} limit={3} />
        </section>

        <section aria-labelledby="matches-title" className="space-y-3">
          <div className="flex items-end justify-between gap-4 px-1">
            <div>
              <h2 id="matches-title" className="pv-eyebrow">Top opportunities</h2>
              <p className="pv-meta mt-1">The strongest matches we can support with evidence.</p>
            </div>
            <Link href="/app/explore" className="shrink-0 text-sm font-semibold text-accent-soft-ink hover:underline">See all</Link>
          </div>
          {!blocked && radar[0] ? <RadarCard top={radar[0]} /> : <FitsList state={twin.fits} limit={3} />}
        </section>

        {!blocked && radar.length > 3 && <UpgradeNudge surface="home_more_matches" context="radar" title={`Providia found ${radar.length} opportunities that fit you`} body="Plus keeps ranking and watching all of them for you and tells you when one changes." />}
        <details data-testid="home-more" className="rounded-xl border border-line bg-surface px-4 py-3">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-[14px] font-semibold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
            <span>More in Providia</span>
            <span className="text-[12px] font-medium text-ink-3">Applications, documents, learning and career tools</span>
          </summary>
          <nav aria-label="More workspace links" className="pt-3">
            <ul data-testid="workspace-links" className="grid gap-2 sm:grid-cols-2">
              {HOME_LINKS.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="flex min-h-12 flex-col justify-center rounded-lg bg-surface-2 px-3 py-2 hover:bg-surface-3">
                    <span className="text-[14px] font-semibold text-ink">{item.label}</span>
                    <span className="text-[12px] text-ink-3">{item.hint}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </details>
      </div>
    </div>
  );
}
