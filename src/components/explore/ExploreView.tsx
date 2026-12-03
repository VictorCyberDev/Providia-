"use client";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Bookmark, History, Search, SearchX, SlidersHorizontal, TriangleAlert, WifiOff, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { OpportunityCard, OpportunityCardSkeleton } from "@/components/opportunity/OpportunityCard";
import { daysLeft } from "@/components/opportunity/DeadlineChip";
import { LargeTitle } from "@/components/home/LargeTitle";
import { assessMatch, intelProfileOf, matchRank } from "@/lib/intel";
import { useFirstLoad } from "@/components/home/useSessionOnce";
import { useViewerCountry } from "@/components/web/useViewerCountry";
import { countryName, isWarning, type Opportunity } from "@/data";
import { destinationsOf } from "@/data/global";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { spring } from "@/lib/motion";
import { setState, useStore, type State } from "@/lib/store";
import { useOnline } from "@/lib/useOnline";
import {
  activeCount,
  DEADLINE_OPTS,
  describeFilters,
  EMPTY_FILTERS,
  FIELD_OPTS,
  FUNDING_OPTS,
  LEVEL_OPTS,
  matchesQuery,
  passesFilters,
  REGION_OPTS,
  regionHeader,
  regionOf,
  type Filters,
  type RegionTab,
} from "./filters";
import { FiltersSheet } from "./FiltersSheet";
import { trackSearch } from "@/lib/analytics";

const selProfile = (s: State) => s.profile;
const selPersonalise = (s: State) => s.consents.personalise.on;
const selHidden = (s: State) => s.hidden;
const selSaved = (s: State) => s.saved;
const selRecent = (s: State) => s.recentSearches;

const MEMO_KEY = "pv:explore:v2"; // v2: "All" became the default tab
interface Memo {
  region: RegionTab;
  filters: Filters;
  q: string;
}
function readMemo(): Partial<Memo> {
  try {
    return JSON.parse(window.sessionStorage.getItem(MEMO_KEY) ?? "{}") as Partial<Memo>;
  } catch {
    return {};
  }
}
function writeMemo(m: Memo) {
  try {
    window.sessionStorage.setItem(MEMO_KEY, JSON.stringify(m));
  } catch {
    /* ignore */
  }
}

/** Explore (Opportunities 7.1–7.4): local first, then Africa, then global. Warnings last, never recommended. */
export function ExploreView({ opportunities }: { opportunities: Opportunity[] }) {
  const params = useSearchParams();
  const router = useRouter();
  const savedView = params.get("view") === "saved";
  const profile = useStore(selProfile);
  const personalise = useStore(selPersonalise);
  const hidden = useStore(selHidden);
  const saved = useStore(selSaved);
  const recent = useStore(selRecent);
  const online = useOnline();
  const loading = useFirstLoad("explore");
  // The country the person is in: their profile, or detected from the network when it isn't set yet.
  const viewer = useViewerCountry().country ?? "";

  const [memo] = useState(readMemo);
  const paramRegion = params.get("region");
  const [region, setRegionState] = useState<RegionTab>(
    paramRegion === "all" || paramRegion === "local" || paramRegion === "africa" || paramRegion === "global" ? paramRegion : (memo.region ?? "all"),
  );
  const [filters, setFiltersState] = useState<Filters>({ ...EMPTY_FILTERS, ...(memo.filters ?? {}) });
  const [q, setQ] = useState(params.get("q") ?? memo.q ?? "");
  const [sheetKey, setSheetKey] = useState(0); // a fresh draft each time the sheet opens
  const [sheetOpen, setSheetOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const remember = (next: Partial<Memo>) => writeMemo({ region, filters, q, ...next });
  const setRegion = (r: RegionTab) => {
    setRegionState(r);
    remember({ region: r });
  };
  const setFilters = (f: Filters) => {
    setFiltersState(f);
    remember({ filters: f });
  };

  const scored = useMemo(() => {
    const ip = intelProfileOf(profile, personalise);
    return opportunities
      .filter((o) => !hidden.includes(o.id) && daysLeft(o.deadline) >= 0)
      .map((o) => ({ o, rank: matchRank(assessMatch(o, ip)), region: regionOf(o, viewer) }));
  }, [profile, personalise, hidden, viewer, opportunities]);

  const destinations = useMemo(() => destinationsOf(scored.map((x) => x.o)), [scored]);
  const inScope = (f: Filters, r: RegionTab = region) => scored.filter((x) => (r === "all" || x.region === r) && matchesQuery(x.o, q) && passesFilters(x.o, f));
  const results = inScope(filters);
  const sortByMatch = (a: (typeof results)[number], b: (typeof results)[number]) => b.rank - a.rank || daysLeft(a.o.deadline) - daysLeft(b.o.deadline);
  const good = results.filter((x) => !isWarning(x.o)).sort(sortByMatch);
  const flagged = results.filter((x) => isWarning(x.o));
  const n = activeCount(filters);

  const commitSearch = (e?: FormEvent) => {
    e?.preventDefault();
    const term = q.trim();
    inputRef.current?.blur();
    remember({ q: term });
    if (!term) return;
    trackSearch(term, good.length);
    setState((s) => ({ ...s, recentSearches: [term, ...s.recentSearches.filter((x) => x.toLowerCase() !== term.toLowerCase())].slice(0, 6) }));
  };

  const chips: Array<{ key: string; label: string; remove: () => void }> = [
    ...filters.levels.map((v) => ({ key: `l-${v}`, label: LEVEL_OPTS.find((o) => o.value === v)!.label, remove: () => setFilters({ ...filters, levels: filters.levels.filter((x) => x !== v) }) })),
    ...filters.fields.map((v) => ({ key: `f-${v}`, label: FIELD_OPTS.find((o) => o.value === v)?.label ?? v, remove: () => setFilters({ ...filters, fields: filters.fields.filter((x) => x !== v) }) })),
    ...filters.funding.map((v) => ({ key: `u-${v}`, label: FUNDING_OPTS.find((o) => o.value === v)!.chip, remove: () => setFilters({ ...filters, funding: filters.funding.filter((x) => x !== v) }) })),
    ...(filters.nationality ? [{ key: "n", label: `Open to ${countryName(filters.nationality)}`, remove: () => setFilters({ ...filters, nationality: "" }) }] : []),
    ...(filters.destinations ?? []).map((v) => ({ key: `c-${v}`, label: `In ${countryName(v)}`, remove: () => setFilters({ ...filters, destinations: filters.destinations.filter((x) => x !== v) }) })),
    ...(filters.deadline !== "any" ? [{ key: "d", label: DEADLINE_OPTS.find((o) => o.value === filters.deadline)!.chip, remove: () => setFilters({ ...filters, deadline: "any" as const }) }] : []),
  ];

  // Widening action for the empty state (7.3): the smallest change that brings results back.
  const widen = (() => {
    if (filters.deadline !== "any" && inScope({ ...filters, deadline: "any" }).length) return { label: "Show any deadline", run: () => setFilters({ ...filters, deadline: "any" }) };
    if (n && inScope(EMPTY_FILTERS).length) return { label: "Clear filters", run: () => setFilters(EMPTY_FILTERS) };
    if (q) return { label: "Clear search", run: () => { setQ(""); remember({ q: "" }); } };
    const other = REGION_OPTS.find((r) => r.value !== region && inScope(filters, r.value).length);
    if (other) return { label: `Show ${other.value === "local" ? "local" : other.label} scholarships`, run: () => setRegion(other.value) };
    return { label: "Clear filters", run: () => setFilters(EMPTY_FILTERS) };
  })();
  const regionName = region === "all" ? "any country" : region === "local" ? countryName(viewer) : region === "africa" ? "Africa" : "the rest of the world";

  const savedOpps = saved.map((id) => opportunities.find((o) => o.id === id || o.slug === id)).filter((o): o is Opportunity => Boolean(o)).sort((a, b) => daysLeft(a.deadline) - daysLeft(b.deadline));

  return (
    <div>
      <LargeTitle title="Explore" subtitle="Find opportunities by subject, destination or study level." />

      <div className="flex flex-col gap-3.5">
        <form role="search" onSubmit={commitSearch} className="relative">
          <label htmlFor="explore-q" className="sr-only">
            Search scholarships
          </label>
          <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-ink-3" />
          <input
            ref={inputRef}
            id="explore-q"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 150)}
            placeholder="Search scholarships, fields, countries"
            enterKeyHint="search"
            autoComplete="off"
            className="h-12 w-full rounded-[14px] bg-surface-2 pl-11 pr-12 text-[16px] text-ink outline-none placeholder:text-ink-3 focus:shadow-[0_0_0_3px_var(--pv-focus)] [&::-webkit-search-cancel-button]:hidden"
          />
          {q && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQ("");
                remember({ q: "" });
                inputRef.current?.focus();
              }}
              className="absolute right-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-ink-3 hover:text-ink"
            >
              <X aria-hidden className="size-[18px]" />
            </button>
          )}
        </form>

        {focused && !q && recent.length > 0 && (
          <div className="flex flex-col gap-2 rounded-lg bg-surface p-3 shadow-1">
            <div className="flex items-center justify-between px-1">
              <span className="text-[13px] font-[650] text-ink-3">Recent searches</span>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setState((s) => ({ ...s, recentSearches: [] }))}
                className="h-9 px-2 text-[13px] font-semibold text-accent-soft-ink"
              >
                Clear
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {recent.map((r) => (
                <button
                  key={r}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setQ(r);
                    remember({ q: r });
                    inputRef.current?.blur();
                  }}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-surface-2 px-3.5 text-[14px] font-medium text-ink-2 hover:text-ink"
                >
                  <History aria-hidden className="size-4 text-ink-3" />
                  {r}
                </button>
              ))}
            </div>
          </div>
        )}

        {online && !savedView && (
          <>
            <div role="tablist" aria-label="Where" className="grid grid-cols-4 gap-1 rounded-[14px] bg-surface-2 p-1">
              {REGION_OPTS.map((r) => {
                const active = r.value === region;
                return (
                  <button
                    key={r.value}
                    type="button"
                    role="tab"
                    id={`tab-${r.value}`}
                    aria-selected={active}
                    aria-controls="explore-results"
                    onClick={() => {
                      haptic("select");
                      setRegion(r.value);
                    }}
                    className={cn("relative h-11 rounded-[10px] text-[14px] font-semibold transition-colors", active ? "text-ink" : "text-ink-3 hover:text-ink-2")}
                  >
                    {active && <motion.span layoutId="explore-region" transition={spring.snappy} className="absolute inset-0 rounded-[10px] bg-surface shadow-[0_1px_3px_rgb(13_19_16/0.12)]" />}
                    <span className="relative">{r.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 no-scrollbar sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:px-0">
              <button
                type="button"
                onClick={() => {
                  haptic("tap");
                  setSheetKey((k) => k + 1);
                  setSheetOpen(true);
                }}
                className="pv-press inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-surface px-4 text-[14px] font-semibold text-ink shadow-1 hover:bg-surface-2"
              >
                <SlidersHorizontal aria-hidden className="size-4" />
                {n ? `Filters · ${n}` : "Filters"}
              </button>
              {chips.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => {
                    haptic("select");
                    c.remove();
                  }}
                  aria-label={`Remove filter: ${c.label}`}
                  className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-surface px-4 text-[14px] font-semibold text-ink-2 shadow-[inset_0_0_0_1px_var(--pv-line)] hover:text-ink"
                >
                  {c.label}
                  <X aria-hidden className="size-3.5 text-ink-3" />
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      <div id="explore-results" role={online && !savedView ? "tabpanel" : undefined} aria-labelledby={online && !savedView ? `tab-${region}` : undefined} className="mt-4">
        {online && savedView ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3 px-1">
              <h2 className="flex items-center gap-2 text-[22px] font-bold leading-[28px] tracking-[-0.02em] text-ink">
                <Bookmark aria-hidden className="size-5 text-accent-soft-ink" />
                Saved · {savedOpps.length}
              </h2>
              <button
                type="button"
                onClick={() => router.replace("/app/explore")}
                className="-my-2 inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-accent-soft-ink hover:underline"
              >
                <ArrowLeft aria-hidden className="size-4" />
                All scholarships
              </button>
            </div>
            <p className="px-1 text-[13px] text-ink-3">Soonest deadline first. Check the official source for current dates.</p>
            <CardGrid>
              {savedOpps.filter((o) => matchesQuery(o, q)).map((o) => (
                <OpportunityCard key={o.id} o={o} href={`/app/s/${o.slug}`} showMatch={!isWarning(o)} />
              ))}
            </CardGrid>
            {!savedOpps.length && (
              <div className="flex flex-col items-center gap-3 px-6 pt-8 text-center">
                <p className="text-[20px] font-bold text-ink">Nothing saved yet</p>
                <p className="max-w-sm text-[15px] leading-[21px] text-ink-3">Tap Save on a scholarship to keep it here and find it again.</p>
                <Button variant="soft" onClick={() => router.replace("/app/explore")}>
                  Browse scholarships
                </Button>
              </div>
            )}
          </div>
        ) : !online ? (
          <div className="flex flex-col gap-3">
            <p role="status" className="flex items-start gap-2.5 rounded-[14px] bg-surface-2 px-3.5 py-3 text-[14px] leading-5 text-ink-2">
              <WifiOff aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>
                You’re offline. Showing your {savedOpps.length} saved {savedOpps.length === 1 ? "scholarship" : "scholarships"}. Reconnect for full listings and current deadlines.
              </span>
            </p>
            <CardGrid>
              {savedOpps.map((o) => (
                <OpportunityCard key={o.id} o={o} href={`/app/s/${o.slug}`} showMatch={!isWarning(o)} />
              ))}
            </CardGrid>
            {!savedOpps.length && <p className="px-1 text-[15px] leading-[21px] text-ink-3">Save scholarships while you’re online and they’ll be here next time you lose signal.</p>}
          </div>
        ) : loading ? (
          <div aria-busy="true" aria-label="Loading scholarships" className="flex flex-col gap-3">
            <div className="skeleton h-[18px] w-56 rounded-md" />
            <CardGrid>
              <OpportunityCardSkeleton />
              <OpportunityCardSkeleton />
              <OpportunityCardSkeleton />
            </CardGrid>
          </div>
        ) : (
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={region}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: 0.16 } }}
              exit={{ opacity: 0, transition: { duration: 0.11 } }}
              className="flex flex-col gap-3"
            >
              {results.length === 0 ? (
                <div className="flex flex-col items-center gap-3.5 px-6 pt-10 text-center">
                  <span className="grid size-[72px] place-items-center rounded-[24px] bg-surface-2 text-ink-3">
                    <SearchX aria-hidden className="size-8" />
                  </span>
                  <h2 className="text-[20px] font-bold text-ink">{q && !n ? `Nothing found for “${q}”` : "No matches with these filters"}</h2>
                  <p className="max-w-sm text-[15px] leading-[21px] text-ink-3">
                    Nothing in {regionName} is open for {q && !n ? `“${q}”` : describeFilters(filters)}. {widen.label === "Show any deadline" ? "Try widening the deadline." : "Try widening your search."}
                  </p>
                  <Button variant="soft" onClick={widen.run}>
                    {widen.label}
                  </Button>
                </div>
              ) : (
                <>
                  <p className="px-1 text-[13px] text-ink-3" aria-live="polite">
                    {regionHeader(region, good.length, viewer)}
                  </p>
                  <CardGrid>
                    {good.map((x) => (
                      <OpportunityCard key={x.o.id} o={x.o} href={`/app/s/${x.o.slug}`} />
                    ))}
                  </CardGrid>
                  {flagged.length > 0 && (
                    <section aria-labelledby="flagged-h" className="mt-4 flex flex-col gap-3">
                      <h2 id="flagged-h" className="flex items-center gap-2 px-1 text-[13px] font-[650] text-ink-3">
                        <TriangleAlert aria-hidden className="size-4 text-danger" />
                        Flagged by Scam Shield · don’t pay or share bank details
                      </h2>
                      <CardGrid>
                        {flagged.map((x) => (
                          <OpportunityCard key={x.o.id} o={x.o} href={`/app/s/${x.o.slug}`} showMatch={false} />
                        ))}
                      </CardGrid>
                    </section>
                  )}
                </>
              )}
            </motion.div>
          </AnimatePresence>
        )}
      </div>

      <FiltersSheet
        key={sheetKey}
        destinations={destinations}
        open={sheetOpen}
        initial={filters}
        countFor={(f) => inScope(f).filter((x) => !isWarning(x.o)).length}
        onApply={(f) => {
          setFilters(f);
          setSheetOpen(false);
        }}
        onClose={() => setSheetOpen(false)}
      />
    </div>
  );
}

function CardGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">{children}</div>;
}
