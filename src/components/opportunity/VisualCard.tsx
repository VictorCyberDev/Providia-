"use client";
import Link from "next/link";
import { motion } from "framer-motion";
import { Bookmark, Check, HelpCircle } from "lucide-react";
import { countryName, type Opportunity } from "@/data";
import { visualIdentityFor, type Theme, type VisualIdentity } from "@/domain/visual/identity";
import { explainMatch } from "@/domain/match/explain";
import { deadlineFromListing } from "@/domain/localisation/listing-deadline";
import { formatDeadline } from "@/domain/localisation/deadline";
import { daysLeft } from "./DeadlineChip";
import { useMatch } from "./useMatch";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { useCalmMotion } from "@/lib/motion";
import { programmeCanonicalPath } from "@/lib/search";
import { actions, useStore, type State } from "@/lib/store";

const selSaved = (s: State) => s.saved;
const selProfile = (s: State) => s.profile;

const THEME: Record<Theme, string> = {
  warm: "from-[#f6d9b8] to-[#e9a98a] text-[#5a2d12]",
  cool: "from-[#cfe3f5] to-[#9bbfe3] text-[#10335a]",
  forest: "from-[#cfe9d8] to-[#86c49f] text-[#0f3d24]",
  dusk: "from-[#dcd3f0] to-[#a99bd6] text-[#2b1f5c]",
  sand: "from-[#efe4c9] to-[#d3bd86] text-[#4d3a0b]",
};

/** The picture area: an approved image, an official logo on a tint, or the Providia editorial fallback. Never broken, never empty. */
export function OpportunityVisual({ id, o, className }: { id: VisualIdentity; o: Pick<Opportunity, "country" | "fields">; className?: string }) {
  const place = o.country === "XX" ? "Online" : countryName(o.country);
  return (
    <div aria-hidden className={cn("relative overflow-hidden bg-gradient-to-br", THEME[id.theme], className)}>
      {id.kind === "image" && id.imageUrl ? (
        // Plain img with explicit size: approved images are small thumbnails, lazy-loaded, and cannot shift the layout.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={id.imageUrl} alt="" width={640} height={360} loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" />
      ) : (
        <>
          <span className="absolute -right-3 -top-5 text-[88px] font-[800] leading-none opacity-[0.14]">{id.initials}</span>
          {id.kind === "logo" && id.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={id.logoUrl} alt="" width={96} height={96} loading="lazy" decoding="async" className="absolute bottom-3 left-3 h-10 w-auto max-w-[45%] rounded-md bg-white/90 object-contain p-1.5" />
          ) : (
            <span className="absolute bottom-3 left-3 grid size-10 place-items-center rounded-xl bg-white/70 text-[15px] font-[750]">{id.initials}</span>
          )}
          <span className="absolute bottom-3 right-3 rounded-full bg-white/70 px-2.5 py-1 text-[12px] font-[650]">{place}</span>
        </>
      )}
    </div>
  );
}

/**
 * Scholarship card (VISUAL_OPPORTUNITIES_V1): picture, provider, destination, how well it fits, funding, deadline, and
 * the few checks that explain the fit. Save is a real button with a label, separate from the link.
 */
export function VisualCard({ o, href, appMode = true, className }: { o: Opportunity; href: string; appMode?: boolean; className?: string }) {
  const saved = useStore(selSaved).includes(o.id);
  const profile = useStore(selProfile);
  const match = useMatch(o);
  const calm = useCalmMotion();
  const id = visualIdentityFor(o);
  const ex = explainMatch(match, { oppId: o.id, country: profile.country, level: profile.level });
  const dl = formatDeadline(deadlineFromListing(o), typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined);
  const left = daysLeft(o.deadline);
  const checks = ex.checks.filter((c) => c.state === "yes").slice(0, 3);
  const resolved = !appMode && o.trust !== "warning" ? programmeCanonicalPath(o) : href;

  return (
    <motion.article layout={!calm} initial={calm ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: calm ? 0 : 0.28 }} className={cn("group relative overflow-hidden rounded-xl bg-surface shadow-1", className)} data-testid="visual-card">
      <Link href={resolved} onClick={() => haptic("tap")} className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent" aria-label={`${o.title}. ${ex.headline}.`}>
        <OpportunityVisual id={id} o={o} className="h-28 w-full" />
        <div className="space-y-2 p-4 pr-14">
          <h3 className="text-[17px] font-[650] leading-[22px] tracking-[-0.015em] text-ink">{o.title}</h3>
          <p className="text-[14px] leading-5 text-ink-3">{id.byline} · {o.country === "XX" ? "Online or several countries" : countryName(o.country)}</p>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px]">
            <span className={cn("font-[650]", ex.headline === "Not a fit right now" ? "text-ink-3" : "text-accent-soft-ink")}>{ex.headline}</span>
            <span className="text-ink-2">{id.fundingLabel}</span>
            <span className="text-ink-3">{left < 0 ? "Closed" : left === 0 ? "Closes today" : `Closes in ${left} ${left === 1 ? "day" : "days"}`}</span>
          </p>
          {dl.secondary && !dl.ambiguous && <p className="text-[12px] text-ink-3">{dl.primary}. {dl.secondary}</p>}
          {(checks.length > 0 || ex.missing) && (
            <ul className="space-y-0.5 pt-1" aria-label="Why it fits">
              {checks.map((c) => (
                <li key={c.key} className="flex items-center gap-1.5 text-[13px] text-ink-2"><Check aria-hidden className="size-3.5 text-accent" strokeWidth={2.6} /> {c.label}</li>
              ))}
              {ex.missing && <li className="flex items-center gap-1.5 text-[13px] text-ink-3"><HelpCircle aria-hidden className="size-3.5" /> {ex.missing.cta}</li>}
            </ul>
          )}
        </div>
      </Link>
      <button
        type="button"
        aria-pressed={saved}
        aria-label={saved ? `Remove ${o.shortTitle} from saved` : `Save ${o.shortTitle}`}
        onClick={() => {
          haptic("select");
          actions.toggleSaved(o.id);
        }}
        className="absolute right-2 top-[7.5rem] grid size-11 place-items-center rounded-full text-ink-2 hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <motion.span key={String(saved)} initial={calm ? false : { scale: 0.7 }} animate={{ scale: 1 }} transition={{ type: "spring", duration: 0.3, bounce: 0.3 }}>
          <Bookmark aria-hidden className={cn("size-5", saved && "fill-current text-accent-soft-ink")} strokeWidth={2} />
        </motion.span>
      </button>
    </motion.article>
  );
}
