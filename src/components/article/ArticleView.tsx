"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Bookmark, BookmarkCheck, CalendarCheck, CalendarX2, ChevronLeft, Clock, ExternalLink, Flag, Info, Share2, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { AdSlot } from "@/components/web/AdSlot";
import { countrySlug } from "@/components/web/countries";
import { OpportunityCard } from "@/components/opportunity/OpportunityCard";
import { ApplicationStatusChip, DeadlineChip, daysLeft, getApplicationState } from "@/components/opportunity/DeadlineChip";
import { TrustBadge } from "@/components/opportunity/TrustBadge";
import { dayMonth, similarOpen } from "@/components/home/derive";
import { ReportSheet } from "@/components/scam/ReportSheet";
import { WarningListing } from "@/components/scam/WarningListing";
import { getOpportunity, type Opportunity } from "@/data";
import { cn } from "@/lib/cn";
import { useCalmMotion } from "@/lib/motion";
import { actions, useHydrated, useStore, type State } from "@/lib/store";
import { useMedia } from "@/lib/useMedia";
import { ArticleTopBar } from "./ArticleTopBar";
import { articleContent, placeOf } from "./content";
import { Insight, LeaveSheet, Toc } from "./parts";
import { WhyPanel } from "@/components/intel/WhyPanel";
import { useOpportunityIntel } from "@/components/intel/useIntel";
import { fitLabel } from "@/lib/intel";
import { CHECK_LABEL } from "@/lib/trust-glossary";
import { shareLink, useSave } from "./useSave";
import { CurrencySwitch, MoneyText } from "@/components/ui/Money";

export type ArticleMode = "public" | "app";

const selUser = (s: State) => s.user;
const selApps = (s: State) => s.applications;
/** Motion board: shared element card → article, spring 380/32. */
const SHARED = { layout: { type: "spring" as const, stiffness: 380, damping: 32 } };

/**
 * One article template for both surfaces (ArticleDesktop / ArticleMobile boards):
 *  - public `/s/[slug]`: labelled ad placeholders for signed-out readers only, logged-out Insight.
 *  - in-app `/app/s/[slug]`: NO ads, Insight mapped to the Vault, "Why 94%".
 * Warning listings render the Scam Shield page instead (no Apply, no ads).
 */
export function ArticleView({ slug, mode, opportunity }: { slug: string; mode: ArticleMode; opportunity?: Opportunity }) {
  const o = opportunity ?? getOpportunity(slug);
  if (!o) return null; // pages call notFound() before rendering
  if (o.trust === "warning") return <WarningListing o={o} mode={mode} />;
  return <Article o={o} mode={mode} />;
}

function Article({ o, mode }: { o: Opportunity; mode: ArticleMode }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const user = useStore(selUser);
  const apps = useStore(selApps);
  const signedIn = hydrated && Boolean(user);
  const calm = useCalmMotion();
  const phone = useMedia("(max-width: 1023px)", true);
  const intel = useOpportunityIntel(o);
  const match = intel.match;
  const { saved, toggle } = useSave(o.slug);
  const c = useMemo(() => articleContent(o), [o]);
  const days = daysLeft(o.deadline);
  const applicationState = getApplicationState(o);
  const closed = applicationState === "expired";
  const canStart = applicationState === "active" || applicationState === "closing-soon" || applicationState === "closes-today";
  const related = useMemo(() => similarOpen(o, closed ? 3 : 2), [o, closed]);
  const existing = apps.find((a) => a.oppId === o.id);
  const [leave, setLeave] = useState(false);
  const [report, setReport] = useState<{ kind: "scam" | "error"; n: number; open: boolean }>({ kind: "scam", n: 0, open: false });
  const showAds = mode === "public";
  const base = mode === "app" ? "/app/s" : "/s";
  const path = `/s/${o.slug}`;

  const start = () => {
    if (!canStart) return;
    if (signedIn) {
      const id = actions.startApplication(o.id);
      router.push(`/app/applications/${id}`);
    } else router.push(`/signup?next=${encodeURIComponent(`/app/s/${o.slug}`)}`);
  };

  const closesLine = closed ? `Closed ${dayMonth(o.deadline)}` : `Closes ${dayMonth(o.deadline)} · ${days === 0 ? "today" : days === 1 ? "1 day left" : `${days} days left`}`;

  return (
    <div className={cn(mode === "public" ? "mx-auto w-full max-w-[1200px] px-5 pb-36 sm:px-6 lg:px-10 lg:pb-20" : "pb-40 lg:pb-10")}>
      {mode === "app" && <ArticleTopBar title={o.shortTitle} slug={o.slug} backHref="/app/explore" />}

      {mode === "public" ? (
        <nav aria-label="Breadcrumb" className="hidden pt-5 text-[14px] text-ink-3 lg:block">
          <ol className="flex flex-wrap items-center gap-2">
            <li>
              <Link href="/scholarships" className="hover:text-ink">
                Scholarships
              </Link>
            </li>
            {o.country !== "XX" && (
              <>
                <li aria-hidden>›</li>
                <li>
                  <Link href={`/scholarships/${countrySlug(o.country)}`} className="hover:text-ink">
                    {placeOf(o)}
                  </Link>
                </li>
              </>
            )}
            <li aria-hidden>›</li>
            <li aria-current="page" className="text-ink-2">
              {o.shortTitle}
            </li>
          </ol>
        </nav>
      ) : (
        <Link href="/app/explore" className="mb-2 hidden items-center gap-1 text-[15px] font-semibold text-accent-soft-ink hover:underline lg:inline-flex">
          <ChevronLeft aria-hidden className="size-4" /> Explore
        </Link>
      )}

      <div className={cn("lg:grid lg:grid-cols-[minmax(0,1fr)_320px]", mode === "public" ? "pt-5 lg:gap-16 lg:pt-9 xl:gap-24" : "pt-1 lg:gap-12")}>
        <article className="flex min-w-0 flex-col gap-[22px] lg:gap-[30px]">
          {/* Header */}
          <div className="flex flex-wrap items-center gap-2">
            <TrustBadge trust={o.trust} lastVerified={o.lastVerified} className="lg:h-8 lg:px-3 lg:text-[13px]" />
            <ApplicationStatusChip opportunity={o} />
            <Badge tone="outline" className="lg:h-8 lg:px-3 lg:text-[13px]">
              {c.kicker}
            </Badge>
            {(c.reviewedOn || o.badges.includes("updated")) && (
              <span className="hidden lg:inline-flex">
                <Badge tone="accent" className="lg:h-8 lg:px-3 lg:text-[13px]">
                  Updated {dayMonth(c.reviewedOn ?? o.lastVerified)}
                </Badge>
              </span>
            )}
          </div>

          {applicationState === "upcoming" && (
            <div role="status" className="rounded-lg bg-surface-2 p-4 text-[15px] leading-6 text-ink-2">
              Applications have not opened yet{o.opens ? " — expected to open " + dayMonth(o.opens, true) + "." : "."} You can review the provider&apos;s requirements, but you cannot start an application yet.
            </div>
          )}
          {applicationState === "verify" && (
            <div role="alert" className="rounded-lg bg-surface-2 p-4 text-[15px] leading-6 text-ink-2">
              Providia cannot currently confirm that this application window is open. Check the official provider page before preparing or submitting an application.
            </div>
          )}

          {closed && (
            <div role="status" className="flex flex-col gap-2 rounded-lg bg-surface-2 p-4">
              <span className="flex items-center gap-2 text-[16px] font-bold text-ink">
                <CalendarX2 aria-hidden className="size-5 text-ink-2" />
                This scholarship has closed
              </span>
              <span className="text-[15px] leading-[21px] text-ink-2">
                The deadline was {dayMonth(o.deadline, true)}. It may open again next year.{" "}
                <a href="#similar" className="font-semibold text-accent-soft-ink underline underline-offset-2">
                  See similar ones still open
                </a>
              </span>
            </div>
          )}

          <motion.h1
            layoutId={calm ? undefined : `opp-title-${o.slug}`}
            transition={SHARED}
            className={cn(
              "text-[32px] font-[750] leading-[37px] tracking-[-0.035em] text-ink",
              mode === "public" ? "lg:text-[56px] lg:font-[770] lg:leading-[60px] lg:tracking-[-0.045em]" : "lg:text-[44px] lg:leading-[50px] lg:tracking-[-0.04em]",
            )}
          >
            {c.headline}
          </motion.h1>
          <p className={cn("text-[19px] leading-[27px] text-ink-2", mode === "public" ? "lg:text-[24px] lg:leading-[35px]" : "lg:text-[21px] lg:leading-[31px]")}>{c.dek}</p>

          {/* Byline: honest AI authorship (n5) */}
          <div className="flex items-center gap-3 border-y border-line py-3.5 lg:gap-3.5 lg:py-[18px]">
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-[15px] font-bold text-accent-soft-ink lg:size-12 lg:text-[18px]">
              {c.full ? "ED" : "P"}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              {c.full ? (
                <>
                  <span className="text-[14px] font-[650] text-ink lg:text-[16px]">
                    {c.editor} · {c.editorRole}
                  </span>
                  <span className="text-[13px] leading-[18px] text-ink-3 lg:text-[14px]">
                    {c.automated
                      ? `Written with AI from the official page, checked ${c.reviewedOn ? dayMonth(c.reviewedOn, true) : ""}. Confirm every detail there before applying.`
                      : `Researched with AI assistance and reviewed by ${c.editor} · Reviewed ${c.reviewedOn ? dayMonth(c.reviewedOn, true) : ""}`}{" "}
                    · {c.readMinutes} min read
                  </span>
                </>
              ) : (
                <>
                  <span className="text-[14px] font-[650] text-ink lg:text-[16px]">Listing summary · Providia</span>
                  <span className="text-[13px] leading-[18px] text-ink-3 lg:text-[14px]">Compiled from the official page. No full article yet, so check every detail there.</span>
                </>
              )}
            </div>
            <div className={cn("flex shrink-0 gap-1.5", mode === "app" && "hidden lg:flex")}>
              <button
                type="button"
                onClick={toggle}
                aria-pressed={saved}
                aria-label={saved ? "Saved — tap to remove" : "Save"}
                className="grid size-11 place-items-center rounded-full bg-surface-2 text-ink transition-transform active:scale-[0.92]"
              >
                {saved ? <BookmarkCheck aria-hidden className="size-5 text-accent-soft-ink" /> : <Bookmark aria-hidden className="size-5" />}
              </button>
              <button
                type="button"
                onClick={() => void shareLink(c.headline, path)}
                aria-label="Share"
                className="grid size-11 place-items-center rounded-full bg-surface-2 text-ink transition-transform active:scale-[0.92]"
              >
                <Share2 aria-hidden className="size-5" />
              </button>
            </div>
          </div>

          {/* Check date + official source, above the fold (n5) */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Badge tone="accent" icon={<CalendarCheck aria-hidden />} className="lg:h-8 lg:px-3 lg:text-[13px]">
              {CHECK_LABEL.lastChecked} {dayMonth(o.lastVerified, true)}
            </Badge>
            {o.officialUrl && (
              <button
                type="button"
                onClick={() => setLeave(true)}
                className="-my-2 inline-flex min-h-11 items-center gap-1.5 text-[14px] font-semibold text-accent-soft-ink hover:underline lg:text-[15px]"
              >
                Official source
                <ExternalLink aria-hidden className="size-4" />
              </button>
            )}
          </div>

          <Insight o={o} c={c} signedIn={signedIn} />
          {signedIn && <WhyPanel intel={intel} />}

          <Section id="who" title="Who it’s for">
            <ul className="flex list-disc flex-col gap-2.5 pl-6 marker:text-ink-3">
              {c.whoFor.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </Section>

          {showAds && (
            <>
              <div className="lg:hidden">
                <AdSlot height={250} />
              </div>
              <div className="hidden lg:block">
                <AdSlot height={280} />
              </div>
            </>
          )}

          <Section id="get" title="What you get">
            <p>
              <MoneyText text={c.whatYouGet} />
            </p>
            <div className="flex items-center gap-2 text-[13px] text-ink-3">
              <CurrencySwitch />
              <span>Converted at today’s rate; the original amount is in brackets.</span>
            </div>
          </Section>

          {c.pullQuote && (
            <blockquote className="text-[24px] font-bold leading-[31px] tracking-[-0.025em] text-accent-soft-ink lg:my-2 lg:text-[36px] lg:leading-[44px] lg:tracking-[-0.03em]">
              “{c.pullQuote}”
            </blockquote>
          )}

          <Section id="requirements" title="Requirements">
            {o.requirements.length ? (
              <ul className="flex list-disc flex-col gap-2.5 pl-6 marker:text-ink-3">
                {o.requirements.map((r, i) => (
                  <li key={r.doc + i}>
                    {r.label}
                    {r.status === "verify" && (
                      <Badge tone="info" icon={<Info aria-hidden />} className="ml-2 translate-y-[-2px]">
                        Check the official page
                      </Badge>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p>We haven’t confirmed the requirements yet. Check the official page.</p>
            )}
          </Section>

          <Section id="apply" title="How to apply">
            <ol className="flex list-decimal flex-col gap-2.5 pl-6 marker:font-semibold marker:text-ink-3">
              {c.howToApply.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </Section>

          <Section id="timeline" title="Timeline">
            <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {c.timeline.map((t) => (
                <li key={t.label} className={cn("flex flex-col gap-1 rounded-[18px] p-4 lg:p-[18px]", t.key ? "bg-ink text-bg" : "bg-surface text-ink")}>
                  <span className="text-[13px] opacity-70">{t.label}</span>
                  <span className="text-[20px] font-[720] lg:text-[22px]">{t.value}</span>
                </li>
              ))}
            </ol>
          </Section>

          {c.tips && (
            <Section id="tips" title="Tips from past applicants">
              <p>{c.tips}</p>
            </Section>
          )}

          <p className="flex items-start gap-2.5 rounded-[14px] bg-surface-2 px-3.5 py-3 text-[14px] leading-5 text-ink-2">
            <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>
              Providia is not affiliated with this scholarship unless stated. We never charge to apply, and neither should they.{" "}
              <Link href="/disclaimer" className="font-semibold text-accent-soft-ink underline underline-offset-2">
                Disclaimer
              </Link>{" "}
              ·{" "}
              <Link href="/editorial" className="font-semibold text-accent-soft-ink underline underline-offset-2">
                Editorial Policy
              </Link>
            </span>
          </p>

          <div className="flex flex-wrap gap-2.5">
            <Button variant="secondary" size="md" icon={<Flag />} onClick={() => setReport((r) => ({ kind: "error", n: r.n + 1, open: true }))}>
              Report an error
            </Button>
            <Button variant="danger" size="md" icon={<ShieldAlert />} onClick={() => setReport((r) => ({ kind: "scam", n: r.n + 1, open: true }))}>
              Report a scam
            </Button>
          </div>

          {related.length > 0 && (
            <section id="similar" aria-labelledby="related-h" className="flex scroll-mt-24 flex-col gap-3.5">
              <h2 id="related-h" className="text-[22px] font-[720] leading-[28px] tracking-[-0.02em] text-ink lg:text-[30px] lg:leading-[36px]">
                {closed ? "Similar scholarships still open" : "Related opportunities"}
              </h2>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                {related.map((r) => (
                  <OpportunityCard key={r.id} o={r} href={`${base}/${r.slug}`} compact showMatch={signedIn} />
                ))}
              </div>
            </section>
          )}
        </article>

        {/* Desktop sidebar: CTA card first and sticky, then TOC, then the ad (n4) */}
        <aside className="hidden lg:block">
          <div className="sticky top-6 flex flex-col gap-5">
            <div className="flex flex-col gap-3.5 rounded-[26px] bg-surface p-6 shadow-2">
              <span className={cn("flex items-center gap-1.5 text-[14px] font-[650]", closed ? "text-ink-3" : "text-warning")}>
                <Clock aria-hidden className="size-4" />
                {closesLine}
              </span>
              {closed ? (
                <>
                  <span className="text-[20px] font-[720] tracking-[-0.02em] text-ink">Applications are closed</span>
                  <span className="text-[14px] leading-5 text-ink-3">Save it to hear if it reopens, or look at similar ones still open.</span>
                  <Button href="#similar" block>See similar open ones</Button>
                </>
              ) : !canStart ? (
                <>
                  <span className="text-[20px] font-[720] tracking-[-0.02em] text-ink">{applicationState === "upcoming" ? "Applications are not open yet" : "Application status needs checking"}</span>
                  <span className="text-[14px] leading-5 text-ink-3">Check the provider&apos;s current application window before proceeding.</span>
                  <Button block variant="soft" onClick={() => setLeave(true)}>Check official provider</Button>
                </>
              ) : (
                <>
                  <span className="text-[20px] font-[720] tracking-[-0.02em] text-ink">{existing ? "Continue your application" : "Start your application"}</span>
                  <span className="text-[14px] leading-5 text-ink-3">Track documents, draft your statement with AI, and get reminders.</span>
                  {signedIn && (
                    <a href="#why" className="text-[13px] font-[650] text-accent-soft-ink hover:underline">
                      {fitLabel(match)} · why?
                    </a>
                  )}
                  <Button block onClick={start}>Start application</Button>
                </>
              )}
              <Button variant="quiet" size="md" block icon={saved ? <BookmarkCheck /> : <Bookmark />} onClick={toggle}>
                {saved ? "Saved" : "Save for later"}
              </Button>
            </div>
            <Toc items={c.toc} />
            {showAds && <AdSlot height={600} />}
          </div>
        </aside>
      </div>

      {/* Phone sticky bar: the card's deadline chip docks here (shared element) */}
      <div
        className={cn(
          "fixed inset-x-0 z-[45] flex items-center gap-3 border-t border-line bg-glass px-4 pt-3 lg:hidden",
          mode === "app" ? "bottom-[calc(var(--pv-tabbar-h)+env(safe-area-inset-bottom))] pb-3" : "bottom-0 pb-[max(12px,env(safe-area-inset-bottom))]",
        )}
      >
        <div className="flex shrink-0 flex-col items-start gap-1">
          <motion.span layoutId={!calm && phone ? `opp-deadline-${o.slug}` : undefined} transition={SHARED}>
            <DeadlineChip deadline={o.deadline} />
          </motion.span>
          {signedIn && !closed && (
            <a href="#why" className="tabular text-[13px] font-[650] text-accent-soft-ink" aria-label={`${fitLabel(match)}. Why?`}>
              {fitLabel(match)}
            </a>
          )}
        </div>
        {closed ? (
          <Button href="#similar" block>See similar open ones</Button>
        ) : !canStart ? (
          <Button block variant="soft" onClick={() => setLeave(true)}>
            {applicationState === "upcoming" ? "Not open yet" : "Verify with provider"}
          </Button>
        ) : (
          <Button block onClick={start}>Start application</Button>
        )}
      </div>

      {o.officialUrl && <LeaveSheet open={leave} onClose={() => setLeave(false)} url={o.officialUrl} provider={o.provider} />}
      <ReportSheet key={report.n} open={report.open} onClose={() => setReport((r) => ({ ...r, open: false }))} kind={report.kind} context={{ subject: o.id }} />
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="flex scroll-mt-24 flex-col gap-2.5 lg:gap-3.5">
      <h2 id={`${id}-h`} className="text-[22px] font-[720] leading-[28px] tracking-[-0.02em] text-ink lg:text-[30px] lg:font-[740] lg:leading-[36px] lg:tracking-[-0.03em]">
        {title}
      </h2>
      <div className="text-[17px] leading-[26px] text-ink lg:text-[20px] lg:leading-[31px]">{children}</div>
    </section>
  );
}
