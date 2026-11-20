"use client";

import Link from "next/link";
import { useMemo } from "react";
import { AlertTriangle, ChevronRight, Compass, FileCheck2, FolderKanban, ShieldAlert, WifiOff } from "lucide-react";
import { getOpportunity, isWarning, type Opportunity } from "@/data";
import { FillBar } from "@/components/ui/FillBar";
import { Button } from "@/components/ui/Button";
import { Skeleton, StateView } from "@/components/ui/States";
import { cn } from "@/lib/cn";
import {
  PRIORITY_LABEL,
  assessMatch,
  assessPriority,
  assessReadiness,
  comparePriority,
  intelProfileOf,
  type PriorityResult,
} from "@/lib/intel";
import { useHydrated, useStore, type Application, type State } from "@/lib/store";
import { useOnline } from "@/lib/useOnline";
import { ELIGIBILITY_LABEL } from "@/lib/trust-glossary";
import { daysLeftOf, daysText, oppFor, unresolvedSavedOpportunityIds } from "./model";

const selApps = (s: State) => s.applications;
const selSaved = (s: State) => s.saved;
const selVault = (s: State) => s.vault;
const selLetters = (s: State) => s.letters;
const selProfile = (s: State) => s.profile;
const selCv = (s: State) => s.cv;
const selPersonalise = (s: State) => s.consents.personalise.on;

const ELIGIBILITY_TEXT = ELIGIBILITY_LABEL;

interface Row {
  o: Opportunity;
  app: Application | null;
  priority: PriorityResult | null;
  eligibility: keyof typeof ELIGIBILITY_TEXT;
  readiness: number | null;
  days: number | null;
  warning: boolean;
  closed: boolean;
  sourceUnconfirmed: boolean;
  submitted: boolean;
}

export function FundingCommandCenter({ opportunities = [] }: { opportunities?: readonly Opportunity[] }) {
  const hydrated = useHydrated();
  const apps = useStore(selApps);
  const saved = useStore(selSaved);
  const vault = useStore(selVault);
  const letters = useStore(selLetters);
  const profile = useStore(selProfile);
  const cv = useStore(selCv);
  const personalise = useStore(selPersonalise);
  const online = useOnline();
  const asOf = new Date().toISOString().slice(0, 10);

  const rows = useMemo<Row[]>(() => {
    const ids = Array.from(new Set([...saved, ...apps.map((a) => a.oppId)]));
    const ip = intelProfileOf(profile, personalise);
    return ids
      .map((id) => {
        const o = opportunities.find((item) => item.id === id || item.slug === id) ?? getOpportunity(id);
        if (!o) return null;
        const app = apps.find((a) => a.oppId === id) ?? null;
        const warning = isWarning(o);
        const closed = Boolean(o.deadline && o.deadline < asOf);
        const sourceUnconfirmed = o.trust !== "verified";
        const match = warning || closed || sourceUnconfirmed ? null : assessMatch(o, ip, asOf);
        const priority = match ? assessPriority(o, match, asOf) : null;
        const ready = app ? assessReadiness({ requirements: o.requirements, app, vault, letters, cv }).pct : null;
        const submitted = app?.status === "submitted" || app?.status === "decision";
        return {
          o,
          app,
          priority,
          eligibility: match?.eligibility.state ?? "likely",
          readiness: ready,
          days: daysLeftOf(o.deadline, asOf),
          warning,
          closed,
          sourceUnconfirmed,
          submitted,
        } satisfies Row;
      })
      .filter((row): row is Row => row !== null)
      .sort((a, b) => {
        if (a.submitted !== b.submitted) return Number(a.submitted) - Number(b.submitted);
        if (a.warning !== b.warning) return Number(a.warning) - Number(b.warning);
        if (a.closed !== b.closed) return Number(a.closed) - Number(b.closed);
        if (a.sourceUnconfirmed !== b.sourceUnconfirmed) return Number(a.sourceUnconfirmed) - Number(b.sourceUnconfirmed);
        if (a.priority && b.priority) {
          const diff = comparePriority(a.priority, b.priority);
          if (diff) return diff;
        } else if (a.priority !== b.priority) return a.priority ? -1 : 1;
        return (a.days ?? 9999) - (b.days ?? 9999) || a.o.id.localeCompare(b.o.id);
      });
  }, [apps, saved, vault, letters, profile, cv, personalise, opportunities, asOf]);

  // Never erase a saved application from the workspace when its live catalogue
  // listing expires, is withdrawn or a collector fetch temporarily fails.
  const missing = unresolvedSavedOpportunityIds(saved, apps.map((a) => a.oppId), opportunities);
  if (!hydrated) return <CommandCenterSkeleton />;

  const active = rows.filter((r) => !r.submitted && !r.closed && !r.warning).length;
  const urgent = rows.filter((r) => !r.submitted && !r.closed && !r.warning && r.days !== null && r.days >= 0 && r.days <= 14).length;
  const needsInfo = missing.length + rows.filter((r) => !r.submitted && !r.warning && (r.closed || r.sourceUnconfirmed || r.eligibility === "cannot-tell" || r.eligibility === "likely")).length;

  return (
    <div className="mx-auto max-w-3xl" data-testid="funding-command-center">
      <header className="mb-5 pt-2 lg:mb-8">
        <p className="mb-2 text-[13px] font-semibold uppercase tracking-[0.12em] text-accent">Funding Command Center</p>
        <h1 className="text-[34px] font-[720] leading-10 tracking-[-0.03em] text-ink">Your funding targets, ordered privately</h1>
        <p className="mt-2 max-w-2xl text-[15px] leading-6 text-ink-3">
          Priority combines M7 eligibility, listing verification, deadline risk and your stated preferences. Readiness comes only from your application, Vault, letters and CV. It is not a prediction of winning.
        </p>
      </header>

      {!online && (
        <p role="status" className="mb-4 flex items-center gap-2 rounded-[14px] bg-surface-2 px-3.5 py-3 text-[14px] leading-5 text-ink-2">
          <WifiOff aria-hidden className="size-4 shrink-0" /> You’re offline. This private command center is using the data already saved on this device.
        </p>
      )}

      <section className="mb-5 grid grid-cols-3 gap-2" aria-label="Funding command summary">
        <Summary value={active} label="active targets" />
        <Summary value={urgent} label="due ≤14 days" />
        <Summary value={needsInfo} label="need review" />
      </section>

      <Link href="/app/application-passport" className="mb-5 flex min-h-[74px] items-center gap-3 rounded-[18px] bg-accent-soft px-4 py-3 text-accent-soft-ink shadow-1 hover:brightness-[0.98]">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface/70"><FileCheck2 aria-hidden className="size-5" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-[650]">Application Passport</span>
          <span className="mt-0.5 block text-[13px] leading-[18px] opacity-80">Check reusable profile facts and documents before deadlines get close.</span>
        </span>
        <ChevronRight aria-hidden className="size-5 shrink-0" />
      </Link>

      {rows.length === 0 && missing.length === 0 ? (
        <div className="rounded-xl bg-surface shadow-1">
          <StateView
            icon={<Compass />}
            tone="accent"
            title="No funding targets yet"
            body="Save a funding opportunity or start an application. It will appear here without changing public discovery ranking."
            action={<Button href="/app/explore">Explore opportunities</Button>}
          />
        </div>
      ) : (
        <ul className="space-y-3" aria-label="Your funding targets">
          {rows.map((row) => <FundingRow key={row.o.id} row={row} />)}
          {missing.map((id) => <UnavailableSavedRow key={id} id={id} app={apps.find((a) => a.oppId === id) ?? null} />)}
        </ul>
      )}

      <section className="mt-8" aria-labelledby="command-tools">
        <h2 id="command-tools" className="mb-2 text-[15px] font-semibold text-ink">Application tools</h2>
        <div className="overflow-hidden rounded-[20px] bg-surface shadow-1">
          {[
            { href: "/app/letters", title: "Recommendation letters", sub: "Prepare and track referee-ready letter drafts" },
            { href: "/app/tools/cv", title: "CV builder", sub: "Keep a reusable one-page CV with your profile" },
            { href: "/app/tools/interview", title: "Interview practice", sub: "Practise likely panel questions before selection stages" },
          ].map((tool, index) => (
            <Link
              key={tool.href}
              href={tool.href}
              className={cn("flex min-h-[64px] items-center gap-3 px-4 py-3 hover:bg-surface-2", index > 0 && "border-t border-line")}
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-[600] text-ink">{tool.title}</span>
                <span className="mt-0.5 block text-[13px] leading-[18px] text-ink-3">{tool.sub}</span>
              </span>
              <ChevronRight aria-hidden className="size-[18px] shrink-0 text-ink-3" />
            </Link>
          ))}
        </div>
      </section>

      <p className="mt-4 flex items-start gap-2 rounded-[14px] bg-surface-2 px-3.5 py-3 text-[12px] leading-5 text-ink-3">
        <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
        Private priority never uses sponsorship, ads, Plus status or provider payments. Warning, closed and source-unconfirmed listings are not prioritized. Always confirm requirements and deadlines on the official page before applying.
      </p>
    </div>
  );
}

function FundingRow({ row }: { row: Row }) {
  const pct = row.readiness === null ? null : Math.max(0, Math.min(100, Math.round(row.readiness)));
  const href = row.app ? `/app/applications/${row.app.id}` : `/app/s/${row.o.id}`;
  const priority = row.warning || row.closed || row.sourceUnconfirmed ? "Not prioritized" : row.submitted ? "Submitted" : row.priority ? PRIORITY_LABEL[row.priority.band] : "Not prioritized";
  const eligibility = row.warning ? "Warning listing — review before relying on it" : row.closed ? "Deadline has passed. Confirm whether a new application cycle exists on the official site." : row.sourceUnconfirmed ? "Source confirmation pending. Check the provider before trusting funding or eligibility." : ELIGIBILITY_TEXT[row.eligibility];

  return (
    <li className="overflow-hidden rounded-[20px] bg-surface shadow-1">
      <Link href={href} className="block px-4 py-4 hover:bg-surface-2 sm:px-5">
        <div className="flex items-start gap-3">
          <span className={cn("mt-0.5 grid size-9 shrink-0 place-items-center rounded-[11px]", row.warning ? "bg-warning-soft text-warning" : "bg-surface-2 text-ink-2")}>
            {row.warning ? <AlertTriangle aria-hidden className="size-[18px]" /> : <FolderKanban aria-hidden className="size-[18px]" />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[16px] font-[650] leading-[21px] text-ink">{row.o.shortTitle}</span>
            <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[12px] font-medium text-ink-3">
              <span data-testid="command-priority">{priority}</span>
              <span>{daysText(row.days)}</span>
              {row.app && <span>{row.app.status.replace("-", " ")}</span>}
            </span>
          </span>
          <ChevronRight aria-hidden className="mt-2 size-[18px] shrink-0 text-ink-3" />
        </div>

        <div className="mt-3 border-t border-line pt-3">
          <p className="text-[12px] leading-[18px] text-ink-3" data-testid="command-eligibility">{eligibility}</p>
          {row.app ? (
            <div className="mt-2 flex items-center gap-3">
              <FillBar value={row.submitted ? 1 : (pct ?? 0) / 100} label={row.submitted ? "Application submitted" : pct === null ? "Readiness not known" : `Application readiness: ${pct}%`} className="max-w-[180px]" />
              <span className="text-[12px] tabular-nums text-ink-3">{row.submitted ? "Submitted" : pct === null ? "–" : `${pct}% ready`}</span>
            </div>
          ) : (
            <p className="mt-2 text-[12px] text-ink-3">Saved target · start an application to track requirement readiness.</p>
          )}
        </div>
      </Link>
    </li>
  );
}

/** Keep existing local work accessible; never manufacture a provider or a source URL. */
function UnavailableSavedRow({ id, app }: { id: string; app: Application | null }) {
  const saved = oppFor(id);
  const href = app ? `/app/applications/${app.id}` : "/app/explore";
  return (
    <li className="rounded-[20px] border border-line bg-surface p-4 shadow-1" data-testid="unavailable-saved-opportunity">
      <div className="flex items-start gap-3">
        <AlertTriangle aria-hidden className="mt-1 size-5 shrink-0 text-warning" />
        <div className="min-w-0 flex-1">
          <p className="text-[16px] font-semibold text-ink">{saved.shortTitle}</p>
          <p className="mt-1 text-[13px] leading-5 text-ink-3">Not found in the current catalogue. It may have closed, been removed, or be temporarily unavailable. The work saved on this device remains intact.</p>
          {app && <p className="mt-1 text-[12px] text-ink-3">Application status: {app.status.replace("-", " ")}</p>}
          <Link href={href} className="mt-3 inline-flex min-h-10 items-center gap-2 text-[14px] font-semibold text-accent-soft-ink underline underline-offset-4">
            {app ? "Continue saved preparation" : "Explore current opportunities"} <ChevronRight aria-hidden className="size-4" />
          </Link>
        </div>
      </div>
    </li>
  );
}

function Summary({ value, label }: { value: number; label: string }) {
  return (
    <div className="rounded-[16px] bg-surface px-3 py-4 text-center shadow-1">
      <p className="text-[24px] font-[720] tabular-nums text-ink">{value}</p>
      <p className="mt-0.5 text-[12px] font-medium text-ink-3">{label}</p>
    </div>
  );
}

function CommandCenterSkeleton() {
  return (
    <div className="mx-auto max-w-3xl" aria-busy="true" aria-label="Loading Funding Command Center">
      <Skeleton className="h-10 w-80" />
      <Skeleton className="mt-3 h-5 w-full" />
      <div className="mt-6 grid grid-cols-3 gap-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 rounded-[16px]" />)}</div>
      <Skeleton className="mt-5 h-24 rounded-[18px]" />
      <Skeleton className="mt-3 h-36 rounded-[20px]" />
      <Skeleton className="mt-3 h-36 rounded-[20px]" />
    </div>
  );
}
