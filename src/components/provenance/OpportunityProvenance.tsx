import type { Opportunity } from "@/data/types";
import { countryName, DEMO_TODAY } from "@/data";
import { loadPublicProvenance } from "@/lib/sources/public-provenance-server";
import { safeHttpUrl } from "@/lib/sources/public-provenance";
import { ChangeHistory } from "./ChangeHistory";
import { WhereThisComesFrom } from "./WhereThisComesFrom";

/**
 * Added beneath the existing opportunity page: the provenance panel and the change history. Server component, no client
 * JavaScript. Warning listings (scam shield) get neither: that page does not present the listing's details as facts.
 */
export async function OpportunityProvenance({ opportunity }: { opportunity: Opportunity }) {
  if (opportunity.trust === "warning") return null;
  const provenance = await loadPublicProvenance(opportunity, DEMO_TODAY, { countryName });
  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-10 px-5 pb-28 pt-4 sm:px-6 lg:px-10 lg:pb-16">
      <WhereThisComesFrom provenance={provenance} officialUrl={safeHttpUrl(opportunity.officialUrl) ?? undefined} />
      <ChangeHistory history={provenance.history} />
    </div>
  );
}
