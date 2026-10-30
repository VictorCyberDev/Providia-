"use client";
/**
 * Public pricing. Every figure comes from PLUS in src/lib/company.ts. `paymentsLive` is decided on the server by
 * paymentsLive() (src/lib/payments.ts), the same gate the checkout routes use: when it is false the page says Plus is
 * not open for payment and offers no purchase path. Only terms the product honours today are stated: Plus is paid in
 * advance, it does not renew automatically, the trial and the refund window are the ones in the Terms and Refund Policy.
 */
import Link from "next/link";
import { PLUS as PLUS_PRICE } from "@/lib/company";
import { beacon } from "@/lib/pricing/beacon";
import { currencyNote, setMarket, usePricing } from "@/lib/pricing/client";
import { COUNTRY_CURRENCY } from "@/domain/pricing/pricing";
import { countryName } from "@/data";
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useHydrated, useStore, type State } from "@/lib/store";
import { currencyFor, currencySymbol } from "./countries";
import { useViewerCountry } from "./useViewerCountry";

const selUser = (s: State) => s.user;
const selPlan = (s: State) => s.plan.tier;

const FREE = ["All matches and articles", "5 recommendation letters a month (3 on official letterhead)", "3 AI statement drafts a month", "1 interview practice, 1 statement check and 1 CV polish a month", "Deadline reminder emails 7 and 2 days before", "Vault up to 10 documents", "Scam Shield"];
const PLUS = ["No monthly limit on letters, all on your university’s official letterhead", "No monthly limit on AI drafts and refinements", "No monthly limit on interview practice with feedback", "No monthly limit on statement checks and CV polishing", "Extra reminders 14 days and 1 day before, and 8 matches a week", "No cap on Vault documents", "No ads"];

export function PricingView({ paymentsLive }: { paymentsLive: boolean }) {
  const hydrated = useHydrated();
  const user = useStore(selUser);
  const tier = useStore(selPlan);
  const { country } = useViewerCountry();
  const { pricing } = usePricing();
  useEffect(() => {
    if (!pricing) return;
    try {
      if (sessionStorage.getItem("pv_price_view")) return;
      sessionStorage.setItem("pv_price_view", "1");
    } catch {
      /* count once per mount */
    }
    beacon("/api/plus/event", { surface: "pricing_page", event: "price_view" });
  }, [pricing]);
  const code = country ?? "";
  const currency = pricing?.currency ?? currencyFor(code || "US");
  const sym = currencySymbol(currency);
  const signedIn = hydrated && Boolean(user);
  const per = `/${PLUS_PRICE.period}`;
  const months = PLUS_PRICE.monthOptions;
  const monthsText = `${months.slice(0, -1).join(", ")} or ${months[months.length - 1]} months`;

  return (
    <div className="mx-auto flex max-w-[880px] flex-col gap-6">
      <div className="grid gap-4 md:grid-cols-2">
        <section aria-labelledby="free-h" className="flex flex-col gap-3 rounded-lg bg-surface p-5 shadow-1 sm:p-6">
          <div className="flex items-baseline justify-between">
            <h2 id="free-h" className="text-[18px] font-bold">
              Free
            </h2>
            <span className="tabular text-[15px] text-ink-3">{sym}0</span>
          </div>
          <ul className="flex flex-col gap-2.5">
            {FREE.map((f) => (
              <li key={f} className="flex gap-2 text-[15px]">
                <Check aria-hidden strokeWidth={2.2} className="mt-0.5 size-4 shrink-0 text-accent-soft-ink" />
                {f}
              </li>
            ))}
          </ul>
          <div className="mt-auto pt-2">{signedIn && tier === "free" ? <Badge tone="neutral">Your plan</Badge> : <span className="text-[13px] text-ink-3">No card needed</span>}</div>
        </section>
        <section aria-labelledby="plus-h" className="pv-night flex flex-col gap-3 rounded-lg p-5 sm:p-6">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="plus-h" className="text-[18px] font-bold">
              Providia Plus
            </h2>
            <span className="text-[20px] font-[720]">
              {!paymentsLive && <span className="mr-1.5 text-[13px] font-medium text-ink-3">Planned</span>}
              {pricing?.display.monthly ?? "–"}<span className="text-[13px] font-medium text-ink-3">{per}</span>
            </span>
          </div>
          <ul className="flex flex-col gap-2.5">
            {PLUS.map((f) => (
              <li key={f} className="flex gap-2 text-[15px] text-ink-2">
                <Check aria-hidden strokeWidth={2.2} className="mt-0.5 size-4 shrink-0 text-accent-soft-ink" />
                {f}
              </li>
            ))}
          </ul>
          {signedIn && tier === "plus" && (
            <div className="pt-2">
              <Badge tone="accent">Your plan</Badge>
            </div>
          )}
        </section>
      </div>
      <section aria-labelledby="terms-h" className="mx-auto flex w-full max-w-[640px] flex-col gap-2.5 rounded-lg bg-surface p-5 shadow-1 sm:p-6">
        <h2 id="terms-h" className="text-[16px] font-bold">
          {paymentsLive ? "Plus terms" : "Plus is not open for payment yet"}
        </h2>
        <ul className="flex flex-col gap-2 text-[14px] leading-[21px] text-ink-2">
          {!paymentsLive && <li>You can’t buy Plus yet. Everything in Free works now, and scholarship applications are always free.</li>}
          <li>
            {paymentsLive ? "Price" : "Planned price"}: {pricing?.display.monthly ?? "shown here once loaded"} a {PLUS_PRICE.period}, billed in {pricing?.currency ?? "the currency shown"} through Paystack.
            {currencyNote(pricing) ? ` ${currencyNote(pricing)}` : ""}
          </li>
          {paymentsLive && <li>Pay for {monthsText} at a time. Plus does not renew automatically, so you are not charged again unless you choose to pay again.</li>}
          <li>A daily AI allowance applies to every account, Plus included.</li>
          <li>Free trial: {PLUS_PRICE.trialDays} days of Plus, and no card is needed to start it. Each account can have one trial, and each network (internet connection) can start one trial in any 12 months.</li>
          {paymentsLive && <li>Refund: ask within {PLUS_PRICE.refundDays} days of your first payment and we refund it in full.</li>}
          {paymentsLive && (
            <li>
              Read the full <Link href="/terms" className="font-medium text-accent-soft-ink underline underline-offset-[3px]">Terms</Link> and{" "}
              <Link href="/refunds" className="font-medium text-accent-soft-ink underline underline-offset-[3px]">Refund and Cancellation Policy</Link>.
            </li>
          )}
        </ul>
      </section>
      <div className="sticky bottom-0 -mx-5 px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 glass hairline-t sm:static sm:mx-auto sm:w-[320px] sm:bg-transparent sm:p-0 sm:shadow-none sm:[backdrop-filter:none]">
        <Button href={signedIn ? "/app/plan" : "/signup"} block>
          {signedIn ? (tier === "plus" ? "Manage plan" : "Go to your plan") : paymentsLive ? "Sign up to get Plus" : "Create a free account"}
        </Button>
      </div>
      <p className="text-center text-[13px] text-ink-3">
        <label>
          Price shown for{" "}
          <select aria-label="Choose your country for pricing" className="rounded-md border border-line bg-surface px-2 py-1" value={pricing?.market ?? ""} onChange={async (e) => { await setMarket(e.target.value || null); window.location.reload(); }}>
            <option value="">Detected automatically</option>
            {Object.keys(COUNTRY_CURRENCY).sort((a, b) => countryName(a).localeCompare(countryName(b))).map((c) => (<option key={c} value={c}>{countryName(c)}</option>))}
          </select>
        </label>
      </p>
      <p className="text-center text-[14px] text-ink-3">Scholarship applications are always free. Providia never asks for application fees.</p>
    </div>
  );
}
