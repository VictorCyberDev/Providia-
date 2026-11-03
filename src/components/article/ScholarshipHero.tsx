"use client";
import Link from "next/link";
import { ArrowRight, Check, ExternalLink, HelpCircle, X } from "lucide-react";
import { useEffect, useMemo } from "react";
import { trackProduct } from "@/lib/product-events";
import { OpportunityVisual } from "@/components/opportunity/VisualCard";
import { useMatch } from "@/components/opportunity/useMatch";
import { daysLeft } from "@/components/opportunity/DeadlineChip";
import { MoneyText } from "@/components/ui/Money";
import { Button } from "@/components/ui/Button";
import { countryName, type Opportunity } from "@/data";
import { roadmapFor } from "@/domain/actions/roadmap";
import { formatDeadline } from "@/domain/localisation/deadline";
import { deadlineFromListing } from "@/domain/localisation/listing-deadline";
import { explainMatch } from "@/domain/match/explain";
import { whyWeAsk } from "@/domain/requirements/resolver";
import { visualIdentityFor } from "@/domain/visual/identity";
import { resolveForApplication } from "@/lib/context-bridge";
import { useFlag } from "@/lib/useFlag";
import { useStore, type State } from "@/lib/store";
import { cn } from "@/lib/cn";

const selProfile = (s: State) => s.profile;
const selSaved = (s: State) => s.saved;
const selApps = (s: State) => s.applications;
const selVault = (s: State) => s.vault;
const selCv = (s: State) => s.cv;
const selLetters = (s: State) => s.letters;
const selUid = (s: State) => s.user?.id;

/**
 * Scholarship detail, structured (VISUAL_OPPORTUNITIES_V1): hero, why it fits, what you still need (resolved requirements,
 * LOCAL_REQUIREMENTS_V1), roadmap, official source. Sits above the existing editorial article, which stays for depth and SEO.
 */
export function ScholarshipHero({ o }: { o: Opportunity }) {
  const profile = useStore(selProfile);
  const saved = useStore(selSaved);
  const apps = useStore(selApps);
  const vault = useStore(selVault);
  const cv = useStore(selCv);
  const letters = useStore(selLetters);
  const uid = useStore(selUid);
  const match = useMatch(o);
  const ex = explainMatch(match, { oppId: o.id, country: profile.country, level: profile.level });
  const id = visualIdentityFor(o);
  const app = apps.find((a) => a.oppId === o.id) ?? null;
  const left = daysLeft(o.deadline);
  const dl = formatDeadline(deadlineFromListing(o), typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined);
  const local = useFlag("LOCAL_REQUIREMENTS_V1");
  const resolved = useMemo(() => (local ? resolveForApplication({ profile, saved, applications: apps, vault, cv, letters }, o, app) : []), [local, profile, saved, apps, vault, cv, letters, o, app]);
  const open = resolved.filter((r) => r.requirement.scope === "scholarship" && r.status !== "satisfied" && r.status !== "not_applicable");
  const road = roadmapFor({ eligibilityChecked: !ex.missing && match.eligibility.state !== "cannot-tell", eligible: match.eligibility.state !== "not-eligible", resolved, appStatus: app?.status ?? null });

  useEffect(() => {
    trackProduct("eligibility_viewed", { found: match.eligibility.state === "cannot-tell" ? 0 : 1 });
  }, [o.id, match.eligibility.state]);

  return (
    <section aria-label="At a glance" className="mb-6 overflow-hidden rounded-2xl bg-surface shadow-1" data-testid="scholarship-hero">
      <OpportunityVisual id={id} o={o} className="h-36 w-full sm:h-48" />
      {id.credit && <p className="px-4 pt-1 text-[11px] text-ink-3">{id.credit}</p>}
      <div className="space-y-5 p-5">
        <div>
          <p className="text-[14px] text-ink-3">{id.byline} · {o.country === "XX" ? "Online or several countries" : countryName(o.country)}</p>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-[14px] sm:grid-cols-3">
            <div><dt className="text-ink-3">Funding</dt><dd className="font-[600] text-ink">{id.fundingLabel}</dd></div>
            <div><dt className="text-ink-3">Deadline</dt><dd className="font-[600] text-ink">{left < 0 ? "Closed" : dl.primary.replace(/^Closes /, "")}</dd>{dl.secondary && !dl.ambiguous && <dd className="text-[12px] text-ink-3">{dl.secondary}</dd>}{dl.ambiguous && <dd className="text-[12px] text-ink-3">Time zone not stated</dd>}</div>
            <div className="col-span-2 sm:col-span-1"><dt className="text-ink-3">Your match</dt><dd className="font-[650] text-accent-soft-ink">{ex.headline}</dd></div>
          </dl>
          <p className="mt-3 text-[14px] leading-5 text-ink-2"><MoneyText text={o.amountText} /></p>
        </div>

        <div>
          <h2 className="text-[17px] font-[700] text-ink">Why it fits</h2>
          <p className="mt-0.5 text-[14px] text-ink-3">Why we&apos;re showing this: {ex.why}</p>
          <ul className="mt-2 space-y-1.5">
            {ex.checks.map((c) => (
              <li key={c.key} className="flex items-start gap-2 text-[14px] leading-5 text-ink-2">
                {c.state === "yes" ? <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-accent" /> : c.state === "no" ? <X aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" /> : <HelpCircle aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-3" />}
                <span><span className="font-[600] text-ink">{c.label}.</span> {c.text}<span className="sr-only"> ({c.state === "yes" ? "matches" : c.state === "no" ? "does not match" : "not checked yet"})</span></span>
              </li>
            ))}
          </ul>
          {ex.missing && <div className="mt-3"><Button href={ex.missing.route} size="sm" iconRight={<ArrowRight aria-hidden className="size-4" />}>{ex.missing.cta}</Button></div>}
        </div>

        {local && open.length > 0 && (
          <div>
            <h2 className="text-[17px] font-[700] text-ink">What you still need</h2>
            <ul className="mt-2 divide-y divide-line">
              {open.map((r) => (
                <li key={r.requirement.id} className="py-2.5">
                  <p className="text-[14px] font-[600] text-ink">{r.requirement.label}{r.certainty !== "confirmed" && <span className="ml-1.5 text-[12px] font-medium text-ink-3">Check the official page</span>}</p>
                  <p className="text-[13px] text-ink-3">{whyWeAsk(r).text}</p>
                  {r.action && !r.action.external && r.status !== "blocked" && r.status !== "waiting_external" && <Link href={r.action.route} className="mt-1 inline-flex min-h-11 items-center text-[14px] font-semibold text-accent-soft-ink hover:underline">{r.action.title}</Link>}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <h2 className="text-[17px] font-[700] text-ink">Your roadmap</h2>
          <ol className="mt-2 space-y-1.5">
            {road.map((s, n) => (
              <li key={s.id} aria-current={s.state === "current" ? "step" : undefined} className="flex items-start gap-3 text-[14px]">
                <span aria-hidden className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-[12px] font-bold", s.state === "done" ? "bg-accent text-accent-ink" : s.state === "current" ? "bg-accent-soft text-accent-soft-ink ring-2 ring-accent" : "bg-surface-2 text-ink-3")}>{s.state === "done" ? <Check className="size-3.5" strokeWidth={3} /> : n + 1}</span>
                <span><span className={cn("font-[600]", s.state === "todo" ? "text-ink-3" : "text-ink")}>{s.label}</span> <span className="text-ink-3">· {s.detail}</span><span className="sr-only">{s.state === "done" ? " (done)" : s.state === "current" ? " (next)" : ""}</span></span>
              </li>
            ))}
          </ol>
        </div>

        <a href={o.officialUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-md bg-surface-2 px-4 text-[15px] font-semibold text-ink hover:bg-surface-3">
          View official source <ExternalLink aria-hidden className="size-4" />
        </a>
      </div>
    </section>
  );
}
