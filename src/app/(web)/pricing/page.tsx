import type { Metadata } from "next";
import { PricingView } from "@/components/web/PricingView";
import { JsonLd } from "@/components/web/JsonLd";
import { softwareApplicationLd } from "@/lib/jsonld";
import { paymentsLive } from "@/lib/payments";

/** What the page says is decided by paymentsLive(), the same gate checkout uses. Prerendered, so it is fixed per deployment. */
const descriptionFor = (live: boolean) =>
  live
    ? `Providia is free to use. Plus is billed per month through Paystack in the currency shown on this page. Plus does not renew automatically.`
    : "Providia is free to use. Providia Plus is not open for payment yet.";

const TITLE = "Providia Pricing: Free Plan and Providia Plus";

export function generateMetadata(): Metadata {
  return { title: TITLE, description: descriptionFor(paymentsLive()), alternates: { canonical: "/pricing" } };
}

export default function PricingPage() {
  const live = paymentsLive();
  return (
    <div className="px-5 pb-12 pt-6 lg:pt-14">
      <JsonLd data={softwareApplicationLd({ path: "/pricing", name: TITLE, description: descriptionFor(live) })} />
      <header className="mx-auto mb-7 max-w-[880px] text-center">
        <p className="mb-2 text-[13px] font-semibold uppercase tracking-[0.07em] text-ink-3">Plans</p>
        <h1 className="text-[34px] font-[740] leading-10 tracking-[-0.035em] lg:text-[48px] lg:leading-[52px]">Free finds. Plus helps you win.</h1>
      </header>
      <PricingView paymentsLive={live} />
    </div>
  );
}
