"use client";
import Link from "next/link";
import { useMemo } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Ban, CalendarCheck, CalendarClock, Lock, ShieldCheck, TriangleAlert, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { OpportunityCard } from "@/components/opportunity/OpportunityCard";
import { daysLeft } from "@/components/opportunity/DeadlineChip";
import { BROWSE_COUNTRIES, countrySlug } from "@/components/web/countries";
import { useViewerCountry } from "@/components/web/useViewerCountry";
import { countryName, getOpportunities } from "@/data";
import { TRUST_TERMS } from "@/lib/trust-glossary";
import { cn } from "@/lib/cn";
import { stagger, useVariants } from "@/lib/motion";
import { useHydrated, useStore, type State } from "@/lib/store";

export function TrustStrip() {
  const items = [
    { icon: ShieldCheck, label: "Every listing sourced and dated" },
    { icon: Users, label: "AI use is disclosed where it matters" },
    { icon: Ban, label: "We never charge application fees" },
    { icon: Lock, label: "Private document controls" },
  ];
  return (
    <ul aria-label="How Providia earns your trust" className="mx-auto grid max-w-[1440px] grid-cols-1 gap-3 px-5 pb-12 pt-4 text-[15px] font-[560] text-ink-2 sm:grid-cols-2 lg:flex lg:justify-center lg:gap-10 lg:px-[120px] lg:pb-[70px] lg:pt-5">
      {items.map(({ icon: Icon, label }) => <li key={label} className="flex items-center gap-2"><Icon aria-hidden strokeWidth={1.8} className="size-5 shrink-0 text-accent-soft-ink" />{label}</li>)}
    </ul>
  );
}

const selUser = (s: State) => s.user;

/** Worldwide for anonymous visitors; explicit profile country may personalize after the user supplies it. */
export function OpenNow() {
  const { country } = useViewerCountry();
  const hydrated = useHydrated();
  const user = useStore(selUser);
  const list = useMemo(() => {
    const open = getOpportunities().filter((o) => o.trust === "verified" && daysLeft(o.deadline) >= 0).slice().sort((a, b) => a.deadline.localeCompare(b.deadline));
    if (country) {
      const local = open.filter((o) => o.country === country);
      const pool = local.length >= 3 ? local : [...local, ...open.filter((o) => o.country !== country)];
      return pool.slice(0, 3);
    }
    const diverse: typeof open = [];
    const seen = new Set<string>();
    for (const opportunity of open) {
      if (!seen.has(opportunity.country)) {
        diverse.push(opportunity);
        seen.add(opportunity.country);
      }
      if (diverse.length === 3) break;
    }
    if (diverse.length < 3) {
      for (const opportunity of open) {
        if (!diverse.includes(opportunity)) diverse.push(opportunity);
        if (diverse.length === 3) break;
      }
    }
    return diverse;
  }, [country]);
  const v = useVariants();
  if (!list.length) return null;
  return (
    <section aria-labelledby="open-now" className="mx-auto max-w-[1440px] px-5 py-12 lg:px-[120px] lg:py-16">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[13px] font-bold uppercase tracking-[0.08em] text-accent-soft-ink">Worldwide opportunities</p>
          <h2 id="open-now" className="mt-1 text-[28px] font-[720] leading-[33px] tracking-[-0.03em] lg:text-[40px] lg:leading-[44px]">Open right now</h2>
          <p className="mt-1.5 text-[15px] text-ink-3">Official-source links and last-checked context stay visible.</p>
        </div>
        <Link href="/scholarships" className="inline-flex h-11 items-center gap-1.5 text-[15px] font-semibold text-accent-soft-ink hover:underline">See all opportunities <ArrowRight aria-hidden className="size-4" /></Link>
      </div>
      <motion.ul className="grid gap-4 md:grid-cols-3" variants={stagger(0.06)} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.2 }}>
        {list.map((o) => <motion.li key={o.id} variants={v} className="flex"><OpportunityCard o={o} href={`/s/${o.slug}`} showMatch={hydrated && Boolean(user)} className="w-full" /></motion.li>)}
      </motion.ul>
    </section>
  );
}

export function SafetySection() {
  const levels = [
    { icon: CalendarCheck, label: TRUST_TERMS.checkedRecently.label, tone: "bg-accent-soft text-accent-soft-ink", body: TRUST_TERMS.checkedRecently.meaning },
    { icon: CalendarClock, label: TRUST_TERMS.checkedStale.label, tone: "bg-surface-3 text-ink-2", body: TRUST_TERMS.checkedStale.meaning },
    { icon: TriangleAlert, label: TRUST_TERMS.warning.label, tone: "bg-danger-soft text-danger-ink", body: TRUST_TERMS.warning.meaning },
  ];
  return (
    <section id="safety" aria-labelledby="safety-title" className="scroll-mt-20 px-3 py-6 sm:px-5 lg:px-[120px] lg:py-10">
      <div className="pv-night mx-auto grid max-w-[1200px] gap-8 rounded-[32px] p-6 sm:p-10 lg:grid-cols-2 lg:gap-16 lg:rounded-[40px] lg:p-16">
        <div className="flex flex-col items-start gap-[18px]">
          <span className="flex items-center gap-2 text-[14px] font-bold tracking-[0.04em] text-accent-soft-ink"><ShieldCheck aria-hidden strokeWidth={1.8} className="size-[18px]" />HOW PROVIDIA CHECKS TRUST</span>
          <h2 id="safety-title" className="text-[34px] font-[740] leading-[38px] tracking-[-0.04em] lg:text-[48px] lg:leading-[52px]">Verified means checked. Sponsored means paid. They never mean the same thing.</h2>
          <Link href="/check" className="mt-2 inline-flex h-[54px] items-center justify-center rounded-md bg-ink px-[22px] text-[17px] font-semibold tracking-[-0.01em] text-ink-inverse transition-transform duration-100 active:scale-[0.97]">Check an opportunity</Link>
        </div>
        <ul className="flex flex-col gap-3.5">
          {levels.map((l) => <li key={l.label} className="flex flex-col gap-3 rounded-[20px] bg-surface-2 p-[18px] sm:flex-row sm:items-start sm:gap-4"><span className={cn("inline-flex h-8 shrink-0 items-center gap-[5px] self-start whitespace-nowrap rounded-full px-3 text-[13px] font-semibold", l.tone)}><l.icon aria-hidden strokeWidth={1.8} className="size-4" />{l.label}</span><span className="text-[15px] leading-[22px] text-ink-2">{l.body}</span></li>)}
        </ul>
      </div>
    </section>
  );
}

export function CountryChips() {
  const { country } = useViewerCountry();
  const codes = country && !BROWSE_COUNTRIES.includes(country as (typeof BROWSE_COUNTRIES)[number]) ? [country, ...BROWSE_COUNTRIES] : [...BROWSE_COUNTRIES];
  return (
    <section id="countries" aria-labelledby="countries-title" className="mx-auto flex max-w-[1440px] scroll-mt-20 flex-col items-center gap-6 px-5 py-14 text-center lg:px-[120px] lg:py-[60px]">
      <div><p className="text-[13px] font-bold uppercase tracking-[0.08em] text-accent-soft-ink">No inferred home market</p><h2 id="countries-title" className="mt-2 text-[28px] font-[740] tracking-[-0.035em] lg:text-[40px]">Explore worldwide</h2></div>
      <ul className="flex max-w-[900px] flex-wrap justify-center gap-2.5">
        <li><Link href="/scholarships" className={cn("inline-flex h-11 items-center rounded-full px-[18px] text-[15px] font-semibold transition-transform active:scale-[0.97]", !country ? "bg-ink text-bg" : "bg-surface text-ink-2 shadow-[inset_0_0_0_1px_var(--pv-line)] hover:text-ink")}>Worldwide</Link></li>
        {codes.map((c) => <li key={c}><Link href={`/scholarships/${countrySlug(c)}`} className={cn("inline-flex h-11 items-center rounded-full px-[18px] text-[15px] font-semibold transition-transform active:scale-[0.97]", c === country ? "bg-ink text-bg" : "bg-surface text-ink-2 shadow-[inset_0_0_0_1px_var(--pv-line)] hover:text-ink")}>{countryName(c)}</Link></li>)}
      </ul>
      <p className="max-w-[720px] text-[14px] leading-6 text-ink-3">Country pages are browsing lenses, not assumptions about who you are.</p>
    </section>
  );
}

export function FinalCta() {
  return (
    <section className="mx-auto flex max-w-[1440px] flex-col items-center gap-[22px] px-5 pb-20 pt-10 text-center lg:px-[120px] lg:pb-[100px] lg:pt-[60px]">
      <span className="text-[13px] font-bold uppercase tracking-[0.08em] text-accent-soft-ink">One world. Your path.</span>
      <h2 className="max-w-[840px] text-[36px] font-[760] leading-[40px] tracking-[-0.045em] lg:text-[56px] lg:leading-[60px]">Start with your real context. See what actually fits.</h2>
      <Button href="/signup" className="h-[58px]">Find my matches</Button>
    </section>
  );
}
