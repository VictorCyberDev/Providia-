"use client";
import { useState } from "react";
import { CreditCard, Gift, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { StateView } from "@/components/ui/States";
import { toast } from "@/components/ui/Toast";
import { SubPage } from "@/components/account/SubPage";
import { PLUS } from "@/lib/company";
import { track } from "@/lib/analytics";
import { authHeader } from "@/lib/supabase/client";
import { currencyNote, usePricing, resetPricing } from "@/lib/pricing/client";
import { cn } from "@/lib/cn";
import { useStore, type State } from "@/lib/store";

const selTier = (s: State) => s.plan.tier;
const selRenews = (s: State) => s.plan.renewsAt;
const OPTIONS = PLUS.monthOptions;

/**
 * Plus checkout through Paystack (card, bank transfer, USSD). The payment happens on Paystack's page; Plus is
 * switched on by the server once Paystack confirms it. Plus doesn't renew automatically.
 */
export default function CheckoutPage() {
  const tier = useStore(selTier);
  const renews = useStore(selRenews);
  const [months, setMonths] = useState<(typeof OPTIONS)[number]>(1);
  const [busy, setBusy] = useState(false);
  const { pricing } = usePricing();

  const pay = async () => {
    setBusy(true);
    track("checkout_start");
    const res = await fetch("/api/pay/start", { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ months, priceVersion: pricing?.priceVersion, currency: pricing?.currency }) }).catch(() => null);
    const b = (await res?.json().catch(() => null)) as { url?: string; reason?: string } | null;
    if (res?.ok && b?.url) {
      window.location.assign(b.url);
      return;
    }
    setBusy(false);
    if (b?.reason === "stale_price" || b?.reason === "currency_changed") resetPricing();
    toast(b?.reason === "signed-out" ? "Log in to buy Plus." : b?.reason === "off" ? "Payments are switched off right now." : b?.reason === "stale_price" || b?.reason === "currency_changed" ? "The price changed. Reload this page to see the current price." : "Couldn’t open the payment page. Try again.", { tone: "error" });
  };

  return (
    <SubPage back="/app/plan" backLabel="Plan" title={tier === "plus" ? "Extend Plus" : "Providia Plus"}>
      <div className="mx-auto flex max-w-md flex-col gap-4">
        {tier === "plus" && renews && (
          <p className="rounded-md bg-accent-soft px-4 py-3 text-[15px] text-accent-soft-ink">
            You’re on Plus until {new Date(renews).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}. Paying now adds time after that date.
          </p>
        )}
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-[14px] font-[650] text-ink-3">How long?</legend>
          {OPTIONS.map((m) => (
            <label key={m} className={cn("flex min-h-14 cursor-pointer items-center gap-3 rounded-lg bg-surface px-4 py-3 shadow-1", months === m && "shadow-[inset_0_0_0_2px_var(--pv-accent)]")}>
              <input type="radio" name="months" value={m} checked={months === m} onChange={() => setMonths(m)} className="size-5 accent-[var(--pv-accent)]" />
              <span className="flex-1 text-[16px] font-semibold text-ink">
                {m === 1 ? "1 month" : `${m} months`}
              </span>
              <span className="tabular text-[16px] text-ink-2">{pricing?.display.byMonths[String(m) as "1" | "3" | "12"] ?? "–"}</span>
            </label>
          ))}
        </fieldset>
        <Button block size="lg" icon={<CreditCard />} loading={busy} disabled={!pricing} onClick={() => void pay()}>
          Pay {pricing?.display.byMonths[String(months) as "1" | "3" | "12"] ?? ""} with Paystack
        </Button>
        {currencyNote(pricing) && <p className="text-[13px] leading-5 text-ink-3">{currencyNote(pricing)}</p>}
        <p className="flex items-start gap-2 text-[13px] leading-5 text-ink-3">
          <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0" />
          Card, bank transfer or USSD on Paystack’s secure page. Providia never sees your card details. Plus doesn’t renew automatically.
        </p>
        <StateView
          icon={<Gift />}
          tone="accent"
          title="Or get Plus free"
          body={`Invite friends: you can get up to ${PLUS.referralRewardMonths} months of Plus free.`}
          action={
            <Button href="/app/invite" variant="secondary">
              Invite friends
            </Button>
          }
        />
      </div>
    </SubPage>
  );
}
