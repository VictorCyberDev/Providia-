"use client";
import Link from "next/link";
import { InstallCard } from "@/components/shell/InstallApp";
import { TrialCard } from "@/components/plan/TrialOffer";
import { useRouter } from "next/navigation";
import { useMemo, type CSSProperties, type ReactNode } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Bell, ChevronRight, Clock, UserRound } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { FillBar } from "@/components/ui/FillBar";
import { ProgressRing } from "@/components/ui/ProgressRing";
import { DeadlineText } from "@/components/opportunity/DeadlineChip";
import { countryName, DEMO_TODAY, regionFor } from "@/data";
import { formatDate } from "@/lib/format";
import { haptic } from "@/lib/haptics";
import { useCalmMotion } from "@/lib/motion";
import { actions, useStore, type State } from "@/lib/store";
import { LargeTitle } from "./LargeTitle";
import { HomeSkeleton } from "./HomeSkeleton";
import { useFirstLoad } from "./useSessionOnce";
import { matchLabel } from "@/lib/intel";
import { RadarCard } from "@/components/intel/RadarCard";
import { useRadar } from "@/components/intel/useIntel";
import { bestMatches, dayMonth, matchBlockers, nextBestAction, profileStrength, readiness, tzFor, upcomingDeadlines, type Scored } from "./derive";

const selUser = (s: State) => s.user;
const selProfile = (s: State) => s.profile;
const selVault = (s: State) => s.vault;
const selCv = (s: State) => s.cv;
const selApps = (s: State) => s.applications;
const selLetters = (s: State) => s.letters;
const selSaved = (s: State) => s.saved;
const selHidden = (s: State) => s.hidden;
const selPersonalise = (s: State) => s.consents.personalise.on;
const selUnread = (s: State) => s.notices.reduce((n, x) => n + (x.read ? 0 : 1), 0);

function greeting(country: string): string {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: tzFor(country) ?? "UTC" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** CSS entrance with a capped stagger (runs off the main thread). */
const enter = (i: number): { className: string; style: CSSProperties } => ({ className: "pv-enter", style: { "--i": Math.min(i, 6) } as CSSProperties });

/**
 * Home, distilled: one focus (the next deadline, how ready you are, the single next step),
 * three picks, and a quiet profile nudge. Everything else lives one tap away
 * (Explore, Applications, the Quick Panel).
 */
export function HomeView() {
  const router = useRouter();
  const user = useStore(selUser);
  const profile = useStore(selProfile);
  const vault = useStore(selVault);
  const cv = useStore(selCv);
  const applications = useStore(selApps);
  const letters = useStore(selLetters);
  const saved = useStore(selSaved);
  const hidden = useStore(selHidden);
  const personalise = useStore(selPersonalise);
  const unread = useStore(selUnread);
  const loading = useFirstLoad("home");

  const strength = useMemo(() => profileStrength(profile, vault), [profile, vault]);
  const blockers = useMemo(() => matchBlockers(profile), [profile]);
  const upcoming = useMemo(() => upcomingDeadlines(saved, applications), [saved, applications]);
  const nba = useMemo(() => nextBestAction({ profile, vault, applications, letters, saved, cv, personalise }), [profile, vault, applications, letters, saved, cv, personalise]);
  const radar = useRadar();
  const picks = useMemo(() => {
    const applied = new Set(applications.map((a) => a.oppId));
    return bestMatches(profile, personalise, hidden)
      .filter((m) => !applied.has(m.o.id))
      .slice(0, 3);
  }, [profile, personalise, hidden, applications]);

  const focus = useMemo(() => {
    const u = upcoming.find((x) => x.app && x.app.status === "in-progress") ?? upcoming[0];
    if (!u) return null;
    return { ...u, r: u.app ? readiness(u.app, u.o, vault, letters, cv) : null };
  }, [upcoming, vault, letters, cv]);

  if (loading) return <HomeSkeleton />;

  const first = (user?.fullName ?? "").split(" ")[0] || "there";
  const dateLine = formatDate(DEMO_TODAY, { weekday: "long", day: "numeric", month: "long" }).replace(/^(\w+) /, "$1, ");

  const runAction = () => {
    haptic("tap");
    if (nba.startOppId) {
      const id = actions.startApplication(nba.startOppId);
      router.push(nba.thenPath === "statement" ? `/app/applications/${id}/statement` : `/app/applications/${id}`);
    } else if (nba.external) window.open(nba.href, "_blank", "noopener,noreferrer");
    else router.push(nba.href);
  };

  return (
    <div className="mx-auto max-w-[1040px]">
      <LargeTitle
        eyebrow={dateLine}
        title={`${greeting(profile.country)}, ${first}`}
        actions={
          <Link
            href="/app/notifications"
            aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}
            className="pv-press relative grid size-11 place-items-center rounded-full text-ink hover:bg-surface-2 lg:hidden"
          >
            <Bell aria-hidden className="size-[22px]" strokeWidth={1.8} />
            {unread > 0 && <span aria-hidden className="absolute right-[11px] top-[10px] size-2 rounded-full bg-danger ring-2 ring-bg" />}
          </Link>
        }
      />

      <div className="mt-2 grid grid-cols-1 gap-10 lg:mt-4 lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-14">
        <div className="flex min-w-0 flex-col gap-10">
          <InstallCard />
          <TrialCard />
          {/* 1 · Focus */}
          <section aria-labelledby="h-focus" style={enter(0).style} className="pv-enter rounded-xl bg-surface p-5 shadow-1 sm:p-6">
            {blockers.length ? (
              <EmptyProfile blockers={blockers} />
            ) : focus ? (
              <>
                <p className="flex items-center gap-1.5 text-[13px] font-[600] text-warning">
                  <Clock aria-hidden className="size-3.5" strokeWidth={2.2} />
                  <span className="tabular">
                    {focus.days === 0 ? "Closes today" : `Closes in ${focus.days} ${focus.days === 1 ? "day" : "days"}`}, {dayMonth(focus.o.deadline)}
                  </span>
                </p>
                <h2 id="h-focus" className="mt-2 text-[22px] font-[700] leading-[28px] tracking-[-0.02em] text-ink">
                  <Link href={focus.app ? `/app/applications/${focus.app.id}` : `/app/s/${focus.o.slug}`} className="hover:underline hover:decoration-line-strong hover:underline-offset-4">
                    {focus.o.shortTitle}
                  </Link>
                </h2>
                {focus.r && (
                  <div className="mt-4 flex items-center gap-3">
                    <FillBar value={focus.r.pct / 100} label={`${focus.o.shortTitle} readiness`} />
                    <span className="tabular shrink-0 text-[13px] font-[600] text-ink-2">{focus.r.pct}% ready</span>
                  </div>
                )}
                <div className="mt-5 flex flex-col gap-4 border-t border-line pt-5 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] text-ink-3">Next step</p>
                    <p className="mt-0.5 text-[16px] font-[600] leading-[22px] text-ink">{nba.title}</p>
                    {nba.reason && <p className="mt-0.5 text-[14px] leading-5 text-ink-3">{nba.reason}</p>}
                  </div>
                  <Button size="md" onClick={runAction} iconRight={<ArrowRight aria-hidden className="size-4" />} className="shrink-0 max-sm:w-full">
                    {nba.cta}
                  </Button>
                </div>
              </>
            ) : (
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <h2 id="h-focus" className="text-[20px] font-[700] leading-[26px] tracking-[-0.02em] text-ink">
                    Nothing due yet
                  </h2>
                  <p className="mt-1 text-[15px] leading-[21px] text-ink-3">Save a scholarship and its deadline and next step will appear here.</p>
                </div>
                <Button size="md" href="/app/explore" className="shrink-0 max-sm:w-full">
                  Explore
                </Button>
              </div>
            )}
          </section>

          {/* 2 · Opportunity radar (src/lib/intel) */}
          {!blockers.length && radar[0] && <RadarCard top={radar[0]} />}

          {/* 3 · Picks */}
          {!blockers.length && (
            <section aria-labelledby="h-picks" {...enter(1)}>
              <div className="mb-3 flex items-baseline justify-between px-1">
                <h2 id="h-picks" className="text-[20px] font-[700] leading-[26px] tracking-[-0.02em] text-ink">
                  Picked for you
                </h2>
                <Link href="/app/explore" className="-my-2 inline-flex min-h-11 items-center gap-0.5 text-[15px] font-[600] text-accent-soft-ink hover:underline">
                  See all
                </Link>
              </div>
              {picks.length ? (
                <ul className="divide-y divide-line overflow-hidden rounded-xl bg-surface shadow-1">
                  {picks.map((m, i) => (
                    <PickRow key={m.o.id} m={m} viewer={profile.country} index={i} />
                  ))}
                </ul>
              ) : (
                <p className="rounded-xl bg-surface p-5 text-[15px] leading-[21px] text-ink-3 shadow-1">
                  Nothing open matches your profile today. New scholarships are added every day.
                </p>
              )}
            </section>
          )}
        </div>

        {/* 3 · Quiet side column */}
        <aside aria-label="At a glance" style={enter(2).style} className="pv-enter flex flex-col gap-8">
          {upcoming.length > 1 && (
            <section aria-labelledby="h-soon" className="hidden lg:block">
              <h2 id="h-soon" className="mb-2 px-1 text-[15px] font-[650] text-ink">
                Coming up
              </h2>
              <ul className="flex flex-col">
                {upcoming.slice(0, 4).map((u) => (
                  <li key={u.o.id}>
                    <Link
                      href={u.app ? `/app/applications/${u.app.id}` : `/app/s/${u.o.slug}`}
                      className="flex min-h-11 items-center justify-between gap-3 rounded-sm px-1 py-2 text-[14px] transition-colors hover:bg-surface-2"
                    >
                      <span className="min-w-0 truncate text-ink-2">{u.o.shortTitle}</span>
                      <span className={`tabular shrink-0 ${u.days <= 14 ? "font-[600] text-warning" : "text-ink-3"}`}>{u.days}d</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {strength.missing.length > 0 && !blockers.length && (
            <Link
              href={strength.missing[0]!.href}
              className="pv-press group flex items-center gap-3.5 rounded-lg px-1 py-2 text-ink transition-colors hover:bg-surface-2 lg:px-3"
            >
              <ProgressRing value={strength.pct / 100} size={44} stroke={4} label="Profile strength" />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-[600]">Profile {strength.pct}% complete</span>
                <span className="block text-[13px] text-ink-3">Add your {strength.missing[0]!.label}</span>
              </span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-3 transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>
          )}
        </aside>
      </div>
    </div>
  );
}

function PickRow({ m, viewer, index }: { m: Scored; viewer: string; index: number }) {
  const calm = useCalmMotion();
  const o = m.o;
  const place = regionFor(o, viewer) === "africa" && o.country !== viewer ? "Africa" : countryName(o.country);
  return (
    <li className="pv-enter" style={{ "--i": index + 2 } as CSSProperties}>
      <Link
        href={`/app/s/${o.slug}`}
        onClick={() => haptic("tap")}
        className="group flex items-center gap-4 px-5 py-4 transition-colors duration-150 hover:bg-surface-2 active:bg-surface-3"
      >
        <span className="min-w-0 flex-1">
          <motion.span layoutId={calm ? undefined : `opp-title-${o.slug}`} className="block text-[16px] font-[600] leading-[21px] tracking-[-0.01em] text-ink">
            {o.title}
          </motion.span>
          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-ink-3">
            <DeadlineText deadline={o.deadline} />
            <span>{place}</span>
            {o.trust === "verified" && <span className="text-accent-soft-ink">Verified</span>}
          </span>
        </span>
        <span className={`tabular shrink-0 text-[15px] font-[650] ${m.match.score === null ? "text-ink-3" : "text-accent-soft-ink"}`} aria-label={matchLabel(m.match)}>
          {m.match.score === null ? "–" : `${m.match.score}%`}
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-3 transition-transform duration-200 group-hover:translate-x-0.5" />
      </Link>
    </li>
  );
}

function EmptyProfile({ blockers }: { blockers: string[] }): ReactNode {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <span className="grid size-12 shrink-0 place-items-center rounded-[16px] bg-surface-2 text-ink-2">
        <UserRound aria-hidden className="size-6" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="h-focus" className="text-[20px] font-[700] leading-[26px] tracking-[-0.02em] text-ink">
          Finish {blockers.length} profile {blockers.length === 1 ? "item" : "items"} to see matches
        </h2>
        <p className="mt-1 text-[15px] leading-[21px] text-ink-3">We need your {blockers.map((b) => b.toLowerCase()).join(" and ")} to check what you qualify for.</p>
      </div>
      <Button size="md" href="/onboarding" className="shrink-0 max-sm:w-full">
        Finish my profile
      </Button>
    </div>
  );
}
