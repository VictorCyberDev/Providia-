import type { Metadata } from "next";
import { PricingView } from "@/components/web/PricingView";

export const metadata: Metadata = { title: "Pricing", description: "Free finds. Plus helps you win. Prices in your local currency." };

export default function PricingPage() {
  return (
    <div className="px-5 pb-12 pt-6 lg:pt-14">
      <header className="mx-auto mb-7 max-w-[880px] text-center">
        <p className="mb-2 text-[13px] font-semibold uppercase tracking-[0.07em] text-ink-3">Plans</p>
        <h1 className="text-[34px] font-[740] leading-10 tracking-[-0.035em] lg:text-[48px] lg:leading-[52px]">Free finds. Plus helps you win.</h1>
      </header>
      <PricingView />
    </div>
  );
}
