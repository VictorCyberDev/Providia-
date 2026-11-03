"use client";
import { Suspense, useEffect, useMemo } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bookmark } from "lucide-react";
import { ExploreView } from "./ExploreView";
import { bestMatches } from "@/components/home/derive";
import { daysLeft } from "@/components/opportunity/DeadlineChip";
import { VisualCard } from "@/components/opportunity/VisualCard";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { getOpportunity, type Opportunity } from "@/data";
import { trackProduct } from "@/lib/product-events";
import { actions, useStore, type State } from "@/lib/store";
import { cn } from "@/lib/cn";

const selProfile = (s: State) => s.profile;
const selSaved = (s: State) => s.saved;
const selHidden = (s: State) => s.hidden;
const selApps = (s: State) => s.applications;

type Mode = "foryou" | "saved" | "browse";

function Section({ id, title, note, items }: { id: string; title: string; note?: string; items: Opportunity[] }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby={id} className="space-y-3">
      <div className="px-1">
        <h2 id={id} className="text-[20px] font-[700] tracking-[-0.02em] text-ink">{title}</h2>
        {note && <p className="text-[14px] text-ink-3">{note}</p>}
      </div>
      <ul className="grid gap-4 sm:grid-cols-2">
        {items.map((o) => (
          <li key={o.id}><VisualCard o={o} href={`/app/s/${o.slug}`} /></li>
        ))}
      </ul>
    </section>
  );
}

function ForYou() {
  const profile = useStore(selProfile);
  const hidden = useStore(selHidden);
  const ready = Boolean(profile.country && profile.level && (profile.course || profile.fields.length));
  const scored = useMemo(() => (ready ? bestMatches(profile, false, hidden).filter((m) => m.match.eligibility.state !== "not-eligible") : []), [profile, hidden, ready]);
  const strongest = scored.slice(0, 4).map((m) => m.o);
  const field = profile.fields.filter((f) => f !== "any");
  const used = new Set(strongest.map((o) => o.id));
  const rest = (pred: (o: Opportunity) => boolean, n = 4) => scored.map((m) => m.o).filter((o) => pred(o) && !used.has(o.id)).slice(0, n);
  const fresh = rest((o) => o.badges.includes("new") || o.badges.includes("updated"));
  const closing = scored.map((m) => m.o).filter((o) => daysLeft(o.deadline) <= 21).sort((a, b) => daysLeft(a.deadline) - daysLeft(b.deadline)).slice(0, 4);
  const funded = rest((o) => o.funding === "full");
  const inField = rest((o) => field.length > 0 && o.fields.some((f) => field.includes(f)));

  useEffect(() => {
    if (scored.length) trackProduct("first_matches_rendered", { found: Math.min(scored.length, 99) });
  }, [scored.length]);

  if (!ready) {
    return (
      <div className="rounded-xl bg-surface p-6 shadow-1" data-testid="foryou-empty">
        <h2 className="text-[20px] font-[700] text-ink">Tell us what you study</h2>
        <p className="mt-1 text-[15px] text-ink-3">Add where you study, your level and your course. Providia then picks the scholarships that fit you, and explains why.</p>
        <div className="mt-4"><Button href="/onboarding" size="md">Add it now</Button></div>
      </div>
    );
  }
  if (!scored.length) {
    return (
      <div className="rounded-xl bg-surface p-6 shadow-1" data-testid="foryou-empty">
        <h2 className="text-[20px] font-[700] text-ink">Nothing open fits yet</h2>
        <p className="mt-1 text-[15px] text-ink-3">Browse every open scholarship, including the ones outside your profile. New ones are added regularly.</p>
        <div className="mt-4"><Button href="/app/explore?view=browse" size="md">Browse all scholarships</Button></div>
      </div>
    );
  }
  return (
    <div className="space-y-8" data-testid="foryou">
      <p className="px-1 text-[15px] text-ink-2">We found <b className="tabular text-ink">{scored.length}</b> {scored.length === 1 ? "opportunity" : "opportunities"} for you.</p>
      <Section id="fy-strong" title="Strongest matches" note="Why each one is here is on the card." items={strongest} />
      <Section id="fy-new" title="New for you" items={fresh} />
      <Section id="fy-close" title="Closing soon" note="Open to you, with a deadline in the next three weeks." items={closing} />
      <Section id="fy-funded" title="Fully funded" items={funded} />
      <Section id="fy-field" title="In your field" items={inField} />
    </div>
  );
}

function Saved() {
  const saved = useStore(selSaved);
  const apps = useStore(selApps);
  const router = useRouter();
  const items = saved.map((id) => getOpportunity(id)).filter((o): o is Opportunity => Boolean(o));
  if (!items.length) {
    return (
      <div className="rounded-xl bg-surface p-6 shadow-1" data-testid="saved-empty">
        <h2 className="text-[20px] font-[700] text-ink">You haven&apos;t saved anything yet</h2>
        <p className="mt-1 text-[15px] text-ink-3">Save a scholarship and Providia keeps its deadline in your reminders.</p>
        <div className="mt-4"><Button href="/app/explore?view=foryou" size="md">See your best matches</Button></div>
      </div>
    );
  }
  return (
    <ul className="grid gap-4 sm:grid-cols-2" data-testid="saved-list">
      {items.map((o) => (
        <li key={o.id} className="space-y-2">
          <VisualCard o={o} href={`/app/s/${o.slug}`} />
          {!apps.some((a) => a.oppId === o.id) && (
            <Button size="sm" variant="secondary" block onClick={() => router.push(`/app/applications/${actions.startApplication(o.id)}`)}>Start application</Button>
          )}
        </li>
      ))}
    </ul>
  );
}

function Tabs({ mode }: { mode: Mode }) {
  const path = usePathname();
  const tabs: Array<[Mode, string]> = [["foryou", "For You"], ["saved", "Saved"], ["browse", "Browse"]];
  return (
    <div role="tablist" aria-label="Scholarships" className="mb-5 inline-flex rounded-full bg-surface-2 p-1">
      {tabs.map(([id, label]) => (
        <Link key={id} role="tab" aria-selected={mode === id} href={`${path}?view=${id}`} replace scroll={false} className={cn("inline-flex min-h-11 items-center rounded-full px-4 text-[15px] font-semibold", mode === id ? "bg-surface text-ink shadow-1" : "text-ink-3 hover:text-ink")}>
          {id === "saved" && <Bookmark aria-hidden className="mr-1.5 size-4" />}
          {label}
        </Link>
      ))}
    </div>
  );
}

function Inner() {
  const sp = useSearchParams();
  const v = sp.get("view");
  const mode: Mode = v === "saved" ? "saved" : v === "browse" || sp.get("q") || sp.get("region") ? "browse" : "foryou";
  return (
    <div>
      {mode !== "browse" && <PageHeader title="Scholarships" subtitle={mode === "saved" ? "The ones you are keeping track of." : "Picked for your country, level and course."} />}
      <Tabs mode={mode} />
      {mode === "foryou" && <ForYou />}
      {mode === "saved" && <Saved />}
      {/* Browse is the existing search and filter experience, unchanged. */}
      {mode === "browse" && <ExploreView />}
    </div>
  );
}

/** /app/explore with VISUAL_OPPORTUNITIES_V1: For You first, Saved and Browse beside it. Search is never removed. */
export function ScholarshipsHome() {
  return (
    <Suspense>
      <Inner />
    </Suspense>
  );
}
