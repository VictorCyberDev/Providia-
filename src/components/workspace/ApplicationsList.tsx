"use client";
import Link from "next/link";
import { useMemo, type CSSProperties } from "react";
import { ChevronRight, Compass, FileSignature, FileUser, MessageCircleQuestion, WifiOff } from "lucide-react";
import { FillBar } from "@/components/ui/FillBar";
import { Button } from "@/components/ui/Button";
import { Skeleton, StateView } from "@/components/ui/States";
import { cn } from "@/lib/cn";
import { useHydrated, useStore, type State } from "@/lib/store";
import { useOnline } from "@/lib/useOnline";
import { daysLeftOf, daysText, fmtDay, oppFor, readiness, requirementStates } from "./model";
import { SectionLabel } from "./ui";

const selApps = (s: State) => s.applications;
const selVault = (s: State) => s.vault;
const selLetters = (s: State) => s.letters;
const selProfile = (s: State) => s.profile;
const selCv = (s: State) => s.cv;

export function ApplicationsList() {
  const hydrated = useHydrated();
  const apps = useStore(selApps);
  const vault = useStore(selVault);
  const letters = useStore(selLetters);
  const profile = useStore(selProfile);
  const cv = useStore(selCv);
  const online = useOnline();

  const rows = useMemo(() => {
    const list = apps.map((a) => {
      const opp = oppFor(a.oppId);
      const states = requirementStates(a, opp, vault, letters, profile, cv);
      const r = readiness(states);
      const submitted = a.status === "submitted" || a.status === "decision";
      return { app: a, opp, pct: submitted ? 1 : opp.missing ? null : r.pct, days: daysLeftOf(opp.deadline), submitted };
    });
    return list.sort((x, y) => Number(x.submitted) - Number(y.submitted) || (x.days ?? 999) - (y.days ?? 999));
  }, [apps, vault, letters, profile, cv]);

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
          <WifiOff aria-hidden className="size-4 shrink-0" /> You’re offline. Everything here is saved and syncs when you’re back online.
        </p>
      )}

      {rows.length === 0 ? (
        <div className="rounded-xl bg-surface shadow-1">
          <StateView
            icon={<Compass />}
            tone="accent"
            title="No applications yet"
            body="Start one from any match. We’ll line up what it needs against your Vault, so you can see what’s missing."
            action={<Button href="/app/explore">Explore matches</Button>}
          />
        </div>
      ) : (
        <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-xl bg-surface shadow-1" aria-label="Your applications">
          {rows.map(({ app, opp, pct, days, submitted }, i) => (
            <li key={app.id} className="pv-enter" style={{ "--i": Math.min(i, 6) } as CSSProperties}>
              <Link href={`/app/applications/${app.id}`} className="group flex items-center gap-4 px-5 py-4 transition-colors duration-150 hover:bg-surface-2">
                <span className="flex min-w-0 flex-1 flex-col gap-2">
                  <span className="max-w-full truncate text-[16px] font-[650] leading-[21px] text-ink">{opp.shortTitle}</span>
                  <span className="flex items-center gap-3">
                    <FillBar value={pct ?? 0} label={pct === null ? "Ready: not known yet" : `Ready: ${Math.round(pct * 100)}%`} className="max-w-[140px]" />
                    <span className="tabular shrink-0 text-[13px] text-ink-3">
                      {submitted ? (
                        <span className="text-accent-soft-ink">Submitted{app.submittedAt ? ` ${fmtDay(app.submittedAt)}` : ""}</span>
                      ) : days !== null && days < 0 ? (
                        "Closed"
                      ) : (
                        <>
                          {pct === null ? "–" : `${Math.round(pct * 100)}%`} ·{" "}
                          <span className={cn(days !== null && days <= 14 && "text-warning")}>{daysText(days)}</span>
                        </>
                      )}
                    </span>
                  </span>
                </span>
                <ChevronRight aria-hidden className="size-[18px] shrink-0 text-ink-3 transition-transform duration-150 group-hover:translate-x-0.5" />
              </Link>
            </li>
          ))}
        </ul>
      )}

      {rows.length > 0 && (
        <p className="mt-3 flex items-center gap-2 px-1 text-[13px] leading-5 text-ink-3">
          Always confirm details on each official page before you apply.
        </p>
      )}

      <section className="mt-10 space-y-3" aria-labelledby="letters-h">
        <SectionLabel id="letters-h">Recommendation letters</SectionLabel>
        <Link href="/app/letters" className="group flex min-h-[60px] items-center gap-3 rounded-xl bg-surface px-5 py-3 shadow-1 transition-colors duration-150 hover:bg-surface-2">
          <span className="grid size-9 shrink-0 place-items-center text-ink-3">
            <FileSignature aria-hidden className="size-[18px]" strokeWidth={1.8} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[16px] font-[560] text-ink">{letters.length ? `${letters.length} letter draft${letters.length === 1 ? "" : "s"}` : "Help your referee help you"}</span>
            <span className="block text-[13px] leading-[18px] text-ink-3">Drafts your referee edits and signs</span>
          </span>
          <ChevronRight aria-hidden className="size-[18px] shrink-0 text-ink-3" />
        </Link>
      </section>

      <section className="mt-8 space-y-3" aria-labelledby="prep-h">
        <SectionLabel id="prep-h">Get ready</SectionLabel>
        <div className="flex flex-col divide-y divide-line overflow-hidden rounded-xl bg-surface shadow-1">
          {[
            { href: "/app/tools/interview", icon: MessageCircleQuestion, title: "Interview practice", sub: "The panel’s likely questions, answered out loud" },
            { href: "/app/tools/cv", icon: FileUser, title: "CV builder", sub: "A one-page CV from your profile" },
          ].map((t) => (
            <Link key={t.href} href={t.href} className="flex min-h-[60px] items-center gap-3 px-5 py-3 transition-colors duration-150 hover:bg-surface-2">
              <span className="grid size-9 shrink-0 place-items-center text-ink-3">
                <t.icon aria-hidden className="size-[18px]" strokeWidth={1.8} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-[560] text-ink">{t.title}</span>
                <span className="block text-[13px] leading-[18px] text-ink-3">{t.sub}</span>
              </span>
              <ChevronRight aria-hidden className="size-[18px] shrink-0 text-ink-3" />
            </Link>
          ))}
        </div>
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
      <div className="flex flex-col divide-y divide-line rounded-xl bg-surface shadow-1">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex flex-col gap-2.5 px-5 py-4">
            <Skeleton className="h-5 w-3/5" />
            <Skeleton className="h-1.5 w-36 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}
