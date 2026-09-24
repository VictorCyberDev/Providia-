"use client";
/**
 * Public pricing (Pricing board 14.1, note n28): prices stay [PRICE] placeholders
 * until set; the currency comes from the detected country. Payments are simulated.
 */
import { useState } from "react";
import { Check } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { countryName } from "@/data";
import { useHydrated, useStore, type State } from "@/lib/store";
import { currencyFor, currencySymbol } from "./countries";
import { useViewerCountry } from "./useViewerCountry";

const selUser = (s: State) => s.user;
const selPlan = (s: State) => s.plan.tier;

const FREE = ["All matches and articles", "Vault up to 10 documents", "3 AI drafts a month", "Scam Shield"];
const PLUS = ["Unlimited AI drafts and refinements", "Recommendation letter builder", "Unlimited Vault", "Priority deadline Routines"];

export function PricingView() {
  const hydrated = useHydrated();
  const user = useStore(selUser);
  const tier = useStore(selPlan);
  const { country, detected } = useViewerCountry();
  const [cycle, setCycle] = useState<"monthly" | "yearly">("monthly");
  const code = country ?? "NG";
  const currency = currencyFor(code);
  const sym = currencySymbol(currency);
  const signedIn = hydrated && Boolean(user);
  const per = cycle === "monthly" ? "/month" : "/year";

  return (
    <div className="mx-auto flex max-w-[880px] flex-col gap-6">
      <Segmented
        label="Billing period"
        value={cycle}
        onChange={setCycle}
        className="flex w-full max-w-[420px] self-center"
        options={[
          { value: "monthly", label: "Monthly" },
          { value: "yearly", label: "Yearly · save [X]%" },
        ]}
      />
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
              {sym}[PRICE]<span className="text-[13px] font-medium text-ink-3">{per}</span>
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
      <p className="text-center text-[13px] leading-5 text-ink-3">
        Prices in {currency} for {countryName(code)}
        {detected ? "" : " (we couldn’t detect your country)"}. Cancel anytime in two taps. Payments are simulated in this demo.
      </p>
      <div className="sticky bottom-0 -mx-5 px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 glass hairline-t sm:static sm:mx-auto sm:w-[320px] sm:bg-transparent sm:p-0 sm:shadow-none sm:[backdrop-filter:none]">
        <Button href={signedIn ? "/app/plan" : "/signup"} block>
          {signedIn && tier === "plus" ? "Manage plan" : "Try Plus"}
        </Button>
      </div>
      <p className="text-center text-[14px] text-ink-3">Scholarship applications are always free. Providia never asks for application fees.</p>
    </div>
  );
}
