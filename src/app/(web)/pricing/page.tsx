import type { Metadata } from "next";
import { PricingView } from "@/components/web/PricingView";
import { JsonLd } from "@/components/web/JsonLd";
import { webPageLd } from "@/lib/jsonld";
import { PLUS } from "@/lib/company";
import { paymentsLive } from "@/lib/payments";

/** What the page says is decided by paymentsLive(), the same gate checkout uses. Prerendered, so it is fixed per deployment. */
const descriptionFor = (live: boolean) =>
  live
    ? `Providia is free to use. Plus costs ${PLUS.label} a ${PLUS.period}, billed in naira through Paystack. Plus does not renew automatically.`
    : "Providia is free to use. Providia Plus is not open for payment yet.";

export function generateMetadata(): Metadata {
  return { title: "Pricing", description: descriptionFor(paymentsLive()), alternates: { canonical: "/pricing" } };
}

export default function PricingPage() {
  const live = paymentsLive();
  return (
    <div className="px-5 pb-12 pt-6 lg:pt-14">
      <JsonLd data={webPageLd({ path: "/pricing", name: "Pricing", description: descriptionFor(live) })} />
      <header className="mx-auto mb-7 max-w-[880px] text-center">
        <p className="mb-2 text-[13px] font-semibold uppercase tracking-[0.07em] text-ink-3">Plans</p>
        <h1 className="text-[34px] font-[740] leading-10 tracking-[-0.035em] lg:text-[48px] lg:leading-[52px]">Free finds. Plus helps you win.</h1>
      </header>
      <PricingView paymentsLive={live} />
    </div>
  );
}
