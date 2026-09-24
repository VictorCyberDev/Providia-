"use client";
import Link from "next/link";
import { useMemo } from "react";
import { motion } from "framer-motion";
import { ChevronRight, Compass, FileSignature, WifiOff } from "lucide-react";
import { Badge, SampleTag } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Skeleton, StateView } from "@/components/ui/States";
import { stagger, useVariants } from "@/lib/motion";
import { useHydrated, useStore, type State } from "@/lib/store";
import { useOnline } from "@/lib/useOnline";
import { daysLeftOf, daysText, fmtDay, oppFor, readiness, requirementStates } from "./model";
import { ReadinessRing, SectionLabel } from "./ui";

const selApps = (s: State) => s.applications;
const selVault = (s: State) => s.vault;
const selLetters = (s: State) => s.letters;
const selProfile = (s: State) => s.profile;

export function ApplicationsList() {
  const hydrated = useHydrated();
  const apps = useStore(selApps);
  const vault = useStore(selVault);
  const letters = useStore(selLetters);
  const profile = useStore(selProfile);
  const online = useOnline();
  const item = useVariants();

  const rows = useMemo(() => {
    const list = apps.map((a) => {
      const opp = oppFor(a.oppId);
      const states = requirementStates(a, opp, vault, letters, profile);
      const r = readiness(states);
      const submitted = a.status === "submitted" || a.status === "decision";
      return { app: a, opp, pct: submitted ? 1 : opp.missing ? null : r.pct, days: daysLeftOf(opp.deadline), submitted };
    });
    return list.sort((x, y) => Number(x.submitted) - Number(y.submitted) || (x.days ?? 999) - (y.days ?? 999));
  }, [apps, vault, letters, profile]);

  const inProgress = rows.filter((r) => !r.submitted).length;
  const submitted = rows.length - inProgress;

  if (!hydrated) return <ListSkeleton />;

  return (
    <div className="mx-auto max-w-2xl">
      <header className="mb-5 pt-2 lg:mb-8">
        <h1 className="text-[34px] font-[720] leading-10 tracking-[-0.03em] text-ink">Applications</h1>
        <p className="mt-1.5 text-[16px] leading-[22px] text-ink-3">
          {rows.length ? `${inProgress} in progress · ${submitted} submitted` : "Everything you’re applying for, in one place."}
        </p>
      </header>

      {!online && (
        <p role="status" className="mb-4 flex items-center gap-2 rounded-[14px] bg-surface-2 px-3.5 py-3 text-[14px] leading-5 text-ink-2">
          <WifiOff aria-hidden className="size-4 shrink-0" /> You’re offline. Everything here is saved on this device.
        </p>
      )}

      {rows.length === 0 ? (
        <div className="rounded-lg bg-surface shadow-1">
          <StateView
            icon={<Compass />}
            tone="accent"
            title="No applications yet"
            body="Start one from any match. We’ll line up what it needs against your Vault, so you can see what’s missing."
            action={<Button href="/app/explore">Explore matches</Button>}
          />
        </div>
      ) : (
        <motion.ul variants={stagger()} initial="hidden" animate="show" className="flex flex-col gap-3" aria-label="Your applications">
          {rows.map(({ app, opp, pct, days, submitted }) => (
            <motion.li key={app.id} variants={item}>
              <Link
                href={`/app/applications/${app.id}`}
                className="flex items-center gap-3.5 rounded-lg bg-surface p-4 shadow-1 transition-[transform,background-color] duration-100 hover:bg-surface-2 active:scale-[0.98]"
              >
                <ReadinessRing pct={pct} size={52} stroke={6} label="Ready" />
                <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                  <span className="max-w-full truncate text-[16px] font-[650] text-ink">{opp.shortTitle}</span>
                  {submitted ? (
                    <Badge tone="accent">Submitted {app.submittedAt ? fmtDay(app.submittedAt) : ""}</Badge>
                  ) : days !== null && days < 0 ? (
                    <Badge tone="neutral">Closed</Badge>
                  ) : (
                    <Badge tone={days === null ? "neutral" : "warning"}>
                      <span className="tabular">{daysText(days)}</span>
                    </Badge>
                  )}
                </span>
                <ChevronRight aria-hidden className="size-[18px] shrink-0 text-ink-3" />
              </Link>
            </motion.li>
          ))}
        </motion.ul>
      )}

      {rows.length > 0 && (
        <p className="mt-3 flex items-center gap-2 px-1 text-[13px] leading-5 text-ink-3">
          <SampleTag /> Every scholarship here is fictional sample data.
        </p>
      )}

      <section className="mt-8 space-y-2" aria-labelledby="letters-h">
        <SectionLabel id="letters-h">Recommendation letters</SectionLabel>
        <Link href="/app/letters" className="flex min-h-[60px] items-center gap-3.5 rounded-lg bg-surface px-4 py-2.5 shadow-1 hover:bg-surface-2">
          <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-surface-2 text-ink-2">
            <FileSignature aria-hidden className="size-[18px]" strokeWidth={1.8} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[16px] font-[560] text-ink">{letters.length ? `${letters.length} letter draft${letters.length === 1 ? "" : "s"}` : "Help your referee help you"}</span>
            <span className="block text-[13px] leading-[18px] text-ink-3">Drafts your referee edits and signs</span>
          </span>
          <ChevronRight aria-hidden className="size-[18px] shrink-0 text-ink-3" />
        </Link>
      </section>
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="mx-auto max-w-2xl" aria-busy="true" aria-label="Loading applications">
      <div className="mb-5 pt-2 lg:mb-8">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="mt-2.5 h-5 w-44" />
      </div>
      <div className="flex flex-col gap-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3.5 rounded-lg bg-surface p-4 shadow-1">
            <Skeleton className="size-[52px] rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-3/5" />
              <Skeleton className="h-6 w-24 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
