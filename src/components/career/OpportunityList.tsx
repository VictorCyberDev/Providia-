import Link from "next/link";
import { TRUST_TERMS } from "@/lib/trust-glossary";
import type { OpportunityLinkResult } from "@/lib/career/opportunity-link";
import { Chip, day, Notice } from "./ui";

/** Opportunities related to the role by field only. Labelled as such; never presented as eligibility or fit. */
export function OpportunityList({ r }: { r: OpportunityLinkResult }) {
  return (
    <div className="flex flex-col gap-3">
      <Notice title={r.basis}><p>{r.note}</p></Notice>
      {r.items.length === 0 ? (
        <p className="rounded-lg bg-surface p-5 text-[15px] leading-6 text-ink-2 shadow-1">{r.emptyReason}</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {r.items.map((o) => (
            <li key={o.slug} className="list-none">
              <article className="flex h-full flex-col gap-2 rounded-lg bg-surface p-5 shadow-1">
                <p className="flex flex-wrap items-center gap-1.5">
                  <Chip>{r.basis}</Chip>
                  {o.matchedOn.map((m) => <Chip key={m}>{m}</Chip>)}
                  {o.trust === "unverified" && <Chip tone="warning">{TRUST_TERMS.checkedStale.label}</Chip>}
                </p>
                <h3 className="text-[17px] font-[680] leading-[1.25] text-ink"><Link href={o.href} className="hover:underline">{o.title}</Link></h3>
                <p className="text-[14px] text-ink-3">{o.provider} · deadline {day(o.deadline)}</p>
              </article>
            </li>
          ))}
        </ul>
      )}
      {r.total > r.items.length && <p className="text-[14px] text-ink-3">{r.total - r.items.length} more related listing{r.total - r.items.length === 1 ? "" : "s"}. <Link href="/app/explore" className="font-semibold text-accent underline-offset-4 hover:underline">Browse Explore</Link></p>}
    </div>
  );
}
