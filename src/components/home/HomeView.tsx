"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, type ReactNode } from "react";
import { motion } from "framer-motion";
import { Bell, Clock, Globe, GraduationCap, PenLine, UserRound, Workflow } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { OpportunityCard } from "@/components/opportunity/OpportunityCard";
import { DEMO_TODAY } from "@/data";
import { DEMO_NOW } from "@/lib/demoSeed";
import { formatDate } from "@/lib/format";
import { haptic } from "@/lib/haptics";
import { stagger, useVariants } from "@/lib/motion";
import { actions, useStore, type State } from "@/lib/store";
import { cn } from "@/lib/cn";
import { LargeTitle } from "./LargeTitle";
import { StrengthRing } from "./StrengthRing";
import { HomeSkeleton } from "./HomeSkeleton";
import { useFirstLoad } from "./useSessionOnce";
import { bestMatches, dayMonth, matchBlockers, nextBestAction, profileStrength, readiness, readinessLine, tzFor, upcomingDeadlines } from "./derive";

const selUser = (s: State) => s.user;
const selProfile = (s: State) => s.profile;
const selVault = (s: State) => s.vault;
const selApps = (s: State) => s.applications;
const selLetters = (s: State) => s.letters;
const selSaved = (s: State) => s.saved;
const selHidden = (s: State) => s.hidden;
const selPersonalise = (s: State) => s.consents.personalise.on;
const selRoutines = (s: State) => s.routines;
const selUnread = (s: State) => s.notices.reduce((n, x) => n + (x.read ? 0 : 1), 0);

function greeting(country: string): string {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: tzFor(country) ?? "UTC" }).format(DEMO_NOW));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export function HomeView() {
  const router = useRouter();
  const user = useStore(selUser);
  const profile = useStore(selProfile);
  const vault = useStore(selVault);
  const applications = useStore(selApps);
  const letters = useStore(selLetters);
  const saved = useStore(selSaved);
  const hidden = useStore(selHidden);
  const personalise = useStore(selPersonalise);
  const routines = useStore(selRoutines);
  const unread = useStore(selUnread);
  const loading = useFirstLoad("home");
  const item = useVariants();

  const strength = useMemo(() => profileStrength(profile, vault), [profile, vault]);
  const blockers = useMemo(() => matchBlockers(profile), [profile]);
  const upcoming = useMemo(() => upcomingDeadlines(saved, applications), [saved, applications]);
  const nba = useMemo(() => nextBestAction({ profile, vault, applications, letters, saved }), [profile, vault, applications, letters, saved]);
  const matches = useMemo(() => bestMatches(profile, personalise, hidden), [profile, personalise, hidden]);
  const local = matches.filter((m) => m.region === "local").slice(0, 2);
  const international = matches.filter((m) => m.region !== "local").slice(0, 2);
  const intlStrong = matches.filter((m) => m.region !== "local" && m.score >= 70).length;
  const jambNeededBy = matches.filter((m) => m.o.requirements.some((r) => r.doc === "jamb")).length;

  const continueApp = useMemo(() => {
    const open = upcoming.filter((u) => u.app && u.app.status === "in-progress");
    const u = open[0];
    if (!u?.app) return null;
    return { app: u.app, o: u.o, r: readiness(u.app, u.o, vault, letters) };
  }, [upcoming, vault, letters]);

  if (loading) return <HomeSkeleton />;

  const first = (user?.fullName ?? "").split(" ")[0] || "there";
  const next = upcoming[0];
  const dateLine = formatDate(DEMO_TODAY, { weekday: "long", day: "numeric", month: "long" }).replace(/^(\w+) /, "$1, ");
  const routineOff = routines.find((r) => !r.on);
  const missingJamb = strength.missing.some((m) => m.key === "jamb");

  const runAction = () => {
    if (nba.startOppId) {
      const id = actions.startApplication(nba.startOppId);
      router.push(`/app/applications/${id}`);
    } else router.push(nba.href);
  };

  return (
    <div>
      <LargeTitle
        eyebrow={dateLine}
        title={`${greeting(profile.country)}, ${first}`}
        actions={
          <Link
            href="/app/notifications"
            aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}
            className="relative grid size-11 place-items-center rounded-full bg-surface text-ink shadow-1 transition-transform active:scale-[0.92] lg:hidden"
          >
            <Bell aria-hidden className="size-5" strokeWidth={1.9} />
            {unread > 0 && <span aria-hidden className="absolute right-[10px] top-[9px] size-[9px] rounded-full bg-danger ring-2 ring-surface" />}
          </Link>
        }
      />

      <motion.div variants={stagger(0.05)} initial="hidden" animate="show" className="flex flex-col">
        {/* Two widgets + one next best action (n18) */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <motion.div variants={item}>
            <Link
              href={strength.missing[0]?.href ?? "/app/me"}
              className="flex h-full flex-col gap-3 rounded-[24px] bg-surface p-4 text-ink shadow-1 transition-transform duration-100 active:scale-[0.97]"
            >
              <StrengthRing pct={strength.pct} />
              <span className="flex flex-col gap-0.5">
                <span className="text-[15px] font-[650]">Profile strength</span>
                <span className="text-[13px] text-ink-3">
                  {strength.missing.length ? `${strength.missing.length} ${strength.missing.length === 1 ? "item" : "items"} to finish` : "All done"}
                </span>
              </span>
            </Link>
          </motion.div>

          <motion.div variants={item}>
            <Link
              href={next ? (next.app ? `/app/applications/${next.app.id}` : `/app/s/${next.o.slug}`) : "/app/explore"}
              className="tile-night flex h-full flex-col justify-between gap-2 rounded-[24px] p-4 transition-transform duration-100 active:scale-[0.97]"
            >
              <span className="tile-amber flex items-center gap-1.5 text-[12px] font-[650] tracking-[0.02em]">
                <Clock aria-hidden className="size-3.5" strokeWidth={2.2} />
                NEXT DEADLINE
              </span>
              {next ? (
                <>
                  <span className="tabular text-[44px] font-[740] leading-[44px] tracking-[-0.04em]">
                    {next.days}
                    <span className="text-[20px] font-semibold tracking-normal"> {next.days === 1 ? "day" : "days"}</span>
                  </span>
                  <span className="tile-sub text-[13px] leading-[17px]">
                    {next.o.shortTitle} · closes {dayMonth(next.o.deadline)}
                  </span>
                </>
              ) : (
                <span className="tile-sub text-[13px] leading-[17px]">Save a scholarship and its deadline appears here.</span>
              )}
            </Link>
          </motion.div>

          <motion.div variants={item} className="col-span-2">
            <div className="flex h-full items-center gap-3.5 rounded-[24px] bg-accent-soft p-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-accent text-accent-ink">
                <PenLine aria-hidden className="size-5" />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[12px] font-bold tracking-[0.03em] text-accent-soft-ink">NEXT BEST ACTION</span>
                <span className="text-[16px] font-semibold leading-[21px] text-ink">{nba.title}</span>
              </div>
              <Button size="sm" onClick={runAction} className="h-11 rounded-sm">
                {nba.cta}
              </Button>
            </div>
          </motion.div>
        </div>

        <div className="mt-7 grid grid-cols-1 gap-7 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8">
          {/* Best matches */}
          <motion.section variants={item} aria-labelledby="h-matches" className="flex flex-col gap-3">
            <SectionHead id="h-matches" title="Best matches for you" action={!blockers.length ? { href: "/app/explore", label: "See all" } : undefined} />
            {blockers.length ? (
              <div className="flex flex-col items-center gap-3 rounded-lg bg-surface px-6 py-8 text-center shadow-1">
                <span className="grid size-14 place-items-center rounded-[20px] bg-surface-2 text-ink-2">
                  <UserRound aria-hidden className="size-6" />
                </span>
                <p className="text-[20px] font-bold text-ink">
                  Finish {blockers.length} profile {blockers.length === 1 ? "item" : "items"} to see matches
                </p>
                <p className="text-[15px] leading-[21px] text-ink-3">We need your {blockers.map((b) => b.toLowerCase()).join(" and ")} to check what you qualify for.</p>
                <Button href="/onboarding" className="mt-1">
                  Finish my profile
                </Button>
              </div>
            ) : (
              <>
                {local.length > 0 && <GroupLabel>LOCAL TO YOU</GroupLabel>}
                <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                  {local.map((m) => (
                    <OpportunityCard key={m.o.id} o={m.o} href={`/app/s/${m.o.slug}`} />
                  ))}
                </div>
                {international.length > 0 && <GroupLabel className="pt-2">INTERNATIONAL</GroupLabel>}
                <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                  {international.map((m, i) => (
                    <OpportunityCard key={m.o.id} o={m.o} href={`/app/s/${m.o.slug}`} className={cn(i > 0 && "hidden xl:flex")} />
                  ))}
                </div>
                {!local.length && !international.length && (
                  <p className="rounded-lg bg-surface p-5 text-[15px] leading-[21px] text-ink-3 shadow-1">
                    Nothing open matches your profile today. New scholarships are added every day; turn on a Routine to hear about 90%+ matches.
                  </p>
                )}
              </>
            )}
          </motion.section>

          <div className="flex min-w-0 flex-col gap-7">
            {continueApp && (
              <motion.section variants={item} aria-labelledby="h-continue" className="flex flex-col gap-3">
                <SectionHead id="h-continue" title="Continue your application" />
                <Link
                  href={`/app/applications/${continueApp.app.id}`}
                  className="flex flex-col gap-3 rounded-lg bg-surface p-[18px] text-ink shadow-1 transition-transform duration-100 active:scale-[0.985]"
                >
                  <span className="flex items-center justify-between gap-3">
                    <span className="text-[16px] font-[650]">{continueApp.o.shortTitle}</span>
                    <span className="tabular shrink-0 text-[14px] font-[650] text-accent-soft-ink">{continueApp.r.pct}% ready</span>
                  </span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                    <span className="block h-full origin-left rounded-full bg-accent" style={{ transform: `scaleX(${continueApp.r.pct / 100})` }} />
                  </span>
                  <span className="text-[13px] leading-[18px] text-ink-3">{readinessLine(continueApp.r)}</span>
                </Link>
              </motion.section>
            )}

            <motion.section variants={item} aria-labelledby="h-suggest" className="flex flex-col gap-3">
              <SectionHead id="h-suggest" title="Smart suggestions" />
              <div className="-mx-5 flex gap-2.5 overflow-x-auto px-5 pb-1 no-scrollbar sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
                <Suggestion
                  href="/app/routines"
                  icon={<Workflow />}
                  title={routineOff ? "Turn on a Routine" : "Your Routines"}
                  body={routineOff ? "Deadline in 7 days → remind me and open the draft" : `${routines.filter((r) => r.on).length} running quietly for you`}
                />
                {missingJamb && (
                  <Suggestion
                    href="/onboarding"
                    icon={<GraduationCap />}
                    title="Add your JAMB result"
                    body={jambNeededBy > 0 ? `Needed by ${jambNeededBy} of your matches` : "Many Nigerian awards ask for it"}
                  />
                )}
                <Suggestion
                  href="/app/explore?region=global"
                  icon={<Globe />}
                  title="Try international"
                  body={intlStrong > 0 ? `You match ${intlStrong} international ${intlStrong === 1 ? "award" : "awards"}` : "See what’s open worldwide"}
                />
              </div>
            </motion.section>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

function SectionHead({ id, title, action }: { id: string; title: string; action?: { href: string; label: string } }) {
  return (
    <div className="flex items-baseline justify-between px-1">
      <h2 id={id} className="text-[22px] font-bold leading-[28px] tracking-[-0.02em] text-ink">
        {title}
      </h2>
      {action && (
        <Link href={action.href} className="-my-2 inline-flex min-h-11 items-center text-[15px] font-semibold text-accent-soft-ink hover:underline">
          {action.label}
        </Link>
      )}
    </div>
  );
}

function GroupLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("px-1 text-[13px] font-[650] tracking-[0.02em] text-ink-3", className)}>{children}</span>;
}

function Suggestion({ href, icon, title, body }: { href: string; icon: ReactNode; title: string; body: string }) {
  return (
    <Link
      href={href}
      onClick={() => haptic("tap")}
      className="flex w-[200px] shrink-0 flex-col gap-2 rounded-[20px] bg-surface p-3.5 text-ink shadow-1 transition-transform duration-100 active:scale-[0.97] lg:w-auto lg:flex-row lg:items-center lg:gap-3"
    >
      <span className="text-accent-soft-ink [&_svg]:size-[22px]" aria-hidden>
        {icon}
      </span>
      <span className="flex flex-col gap-1 lg:gap-0.5">
        <span className="text-[15px] font-[650]">{title}</span>
        <span className="text-[13px] leading-[18px] text-ink-3">{body}</span>
      </span>
    </Link>
  );
}
