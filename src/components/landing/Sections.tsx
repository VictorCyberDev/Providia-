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
import { cn } from "@/lib/cn";
import { stagger, useVariants } from "@/lib/motion";
import { useHydrated, useStore, type State } from "@/lib/store";

/** Verifiable practices only — no invented numbers (note n3). */
export function TrustStrip() {
  const items = [
    { icon: ShieldCheck, label: "Every listing sourced and dated" },
    { icon: Users, label: "Articles reviewed by a named editor" },
    { icon: Ban, label: "Never asks for fees" },
    { icon: Lock, label: "Encrypted document vault" },
  ];
  return (
    <ul aria-label="How we earn your trust" className="mx-auto grid max-w-[1440px] grid-cols-1 gap-3 px-5 pb-12 pt-4 text-[15px] font-[560] text-ink-2 sm:grid-cols-2 lg:flex lg:justify-center lg:gap-10 lg:px-[120px] lg:pb-[70px] lg:pt-5">
      {items.map(({ icon: Icon, label }) => (
        <li key={label} className="flex items-center gap-2">
          <Icon aria-hidden strokeWidth={1.8} className="size-5 shrink-0 text-accent-soft-ink" />
          {label}
        </li>
      ))}
    </ul>
  );
}

const selUser = (s: State) => s.user;

/** Listings open right now that were checked in the last 21 days, local-first, soonest deadline. */
export function OpenNow() {
  const { country } = useViewerCountry();
  const hydrated = useHydrated();
  const user = useStore(selUser);
  const viewer = country ?? "NG";
  const list = useMemo(() => {
    const open = getOpportunities().filter((o) => o.trust === "verified" && daysLeft(o.deadline) >= 0);
    const local = open.filter((o) => o.country === viewer);
    const pool = local.length >= 3 ? local : [...local, ...open.filter((o) => o.country !== viewer)];
    return pool.slice().sort((a, b) => a.deadline.localeCompare(b.deadline)).slice(0, 3);
  }, [viewer]);
  const v = useVariants();
  if (!list.length) return null;
  return (
    <section aria-labelledby="open-now" className="mx-auto max-w-[1440px] px-5 py-12 lg:px-[120px] lg:py-16">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="open-now" className="text-[28px] font-[720] leading-[33px] tracking-[-0.03em] lg:text-[40px] lg:leading-[44px]">
            Open right now
          </h2>
          <p className="mt-1.5 text-[15px] text-ink-3">Every listing links to its official source and shows when we last checked it.</p>
        </div>
        <Link href="/scholarships" className="inline-flex h-11 items-center gap-1.5 text-[15px] font-semibold text-accent-soft-ink hover:underline">
          See all scholarships <ArrowRight aria-hidden className="size-4" />
        </Link>
      </div>
      <motion.ul className="grid gap-4 md:grid-cols-3" variants={stagger(0.06)} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.2 }}>
        {list.map((o) => (
          <motion.li key={o.id} variants={v} className="flex">
            <OpportunityCard o={o} href={`/s/${o.slug}`} showMatch={hydrated && Boolean(user)} className="w-full" />
          </motion.li>
        ))}
      </motion.ul>
    </section>
  );
}

/** "How Providia keeps you safe from scams" — calm, green rule; red only for Warning. */
export function SafetySection() {
  const levels = [
    { icon: CalendarCheck, label: "Checked recently", tone: "bg-accent-soft text-accent-soft-ink", body: "We checked the official page in the last 21 days. Every listing shows how long ago." },
    { icon: CalendarClock, label: "Checked over 21 days ago", tone: "bg-surface-3 text-ink-2", body: "It may have changed since. Check the official page yourself." },
    {
      icon: TriangleAlert,
      label: "Warning",
      tone: "bg-danger-soft text-danger-ink",
      body: "Asks for fees or bank details, guarantees a win, or can’t be found anywhere reputable. A person reviews every one.",
    },
  ];
  return (
    <section id="safety" aria-labelledby="safety-title" className="scroll-mt-20 px-3 py-6 sm:px-5 lg:px-[120px] lg:py-10">
      <div className="pv-night mx-auto grid max-w-[1200px] gap-8 rounded-[32px] p-6 sm:p-10 lg:grid-cols-2 lg:gap-16 lg:rounded-[40px] lg:p-16">
        <div className="flex flex-col items-start gap-[18px]">
          <span className="flex items-center gap-2 text-[14px] font-bold tracking-[0.04em] text-accent-soft-ink">
            <ShieldCheck aria-hidden strokeWidth={1.8} className="size-[18px]" />
            HOW PROVIDIA KEEPS YOU SAFE FROM SCAMS
          </span>
          <h2 id="safety-title" className="text-[34px] font-[740] leading-[38px] tracking-[-0.04em] lg:text-[48px] lg:leading-[52px]">
            Real scholarships never ask you to pay. Neither do we.
          </h2>
          <Link
            href="/check"
            className="mt-2 inline-flex h-[54px] items-center justify-center rounded-md bg-ink px-[22px] text-[17px] font-semibold tracking-[-0.01em] text-ink-inverse transition-transform duration-100 active:scale-[0.97]"
          >
            Check a scholarship now
          </Link>
        </div>
        <ul className="flex flex-col gap-3.5">
          {levels.map((l) => (
            <li key={l.label} className="flex flex-col gap-3 rounded-[20px] bg-surface-2 p-[18px] sm:flex-row sm:items-start sm:gap-4">
              <span className={cn("inline-flex h-8 shrink-0 items-center gap-[5px] self-start whitespace-nowrap rounded-full px-3 text-[13px] font-semibold", l.tone)}>
                <l.icon aria-hidden strokeWidth={1.8} className="size-4" />
                {l.label}
              </span>
              <span className="text-[15px] leading-[22px] text-ink-2">{l.body}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function CountryChips() {
  const { country } = useViewerCountry();
  const viewer = country ?? "NG";
  const codes = BROWSE_COUNTRIES.includes(viewer as (typeof BROWSE_COUNTRIES)[number]) ? [...BROWSE_COUNTRIES] : [viewer, ...BROWSE_COUNTRIES];
  return (
    <section id="countries" aria-labelledby="countries-title" className="mx-auto flex max-w-[1440px] scroll-mt-20 flex-col items-center gap-6 px-5 py-14 text-center lg:px-[120px] lg:py-[60px]">
      <h2 id="countries-title" className="text-[28px] font-[740] tracking-[-0.035em] lg:text-[40px]">
        Browse by country
      </h2>
      <ul className="flex max-w-[900px] flex-wrap justify-center gap-2.5">
        {codes.map((c) => (
          <li key={c}>
            <Link
              href={`/scholarships/${countrySlug(c)}`}
              className={cn(
                "inline-flex h-11 items-center rounded-full px-[18px] text-[15px] font-semibold transition-transform active:scale-[0.97]",
                c === viewer ? "bg-ink text-bg" : "bg-surface text-ink-2 shadow-[inset_0_0_0_1px_var(--pv-line)] hover:text-ink",
              )}
            >
              {countryName(c)}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function FinalCta() {
  return (
    <section className="mx-auto flex max-w-[1440px] flex-col items-center gap-[22px] px-5 pb-20 pt-10 text-center lg:px-[120px] lg:pb-[100px] lg:pt-[60px]">
      <h2 className="text-[36px] font-[760] leading-[40px] tracking-[-0.045em] lg:text-[56px] lg:leading-[60px]">Your next scholarship is out there.</h2>
      <Button href="/signup" className="h-[58px]">
        Get started — it’s free
      </Button>
    </section>
  );
}
