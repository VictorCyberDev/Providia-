"use client";
import { PROVIDERS } from "@/lib/company";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Switch } from "@/components/ui/Switch";
import { StateView } from "@/components/ui/States";
import { Note, SubPage } from "@/components/account/SubPage";
import { currencyFor, PAY_METHODS, RECEIPT_ID, type PayMethod } from "@/components/plan/pricing";
import { actions, setState, useStore, type State } from "@/lib/store";
import { useOnline } from "@/lib/useOnline";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";

const selPlan = (s: State) => s.plan;
const selCountry = (s: State) => s.profile.country;
const DAY = 86_400_000;

export default function CheckoutPage() {
  const router = useRouter();
  const plan = useStore(selPlan);
  const country = useStore(selCountry);
  const online = useOnline();
  const cur = currencyFor(country);
  const [method, setMethod] = useState<PayMethod>("card");
  const [decline, setDecline] = useState(false);
  const [busy, setBusy] = useState(false);

  if (plan.tier === "plus" && !busy) {
    return (
      <SubPage back="/app/plan" backLabel="Plan" title="Checkout">
        <StateView title="You’re already on Plus" body="Manage your plan, receipts and payment method from Plan." action={<Button href="/app/plan">Manage plan</Button>} />
      </SubPage>
    );
  }

  const pay = () => {
    setBusy(true);
    setTimeout(() => {
      if (decline) {
        haptic("error");
        router.push("/payment-failed");
        return;
      }
      const now = Date.now();
      const m = PAY_METHODS.find((x) => x.id === method)!;
      setState((s) => ({
        ...s,
        plan: {
          ...s.plan,
          tier: "plus",
          renewsAt: now + 30 * DAY,
          cancelAt: null,
          receipts: [{ id: s.plan.receipts.some((r) => r.id === RECEIPT_ID) ? `PV-2026-${String(Math.floor(100000 + Math.random() * 899999))}` : RECEIPT_ID, at: now, amount: cur.price, method: m.receipt }, ...s.plan.receipts],
        },
      }));
      actions.notify({ kind: "system", title: "You’re on Plus", body: "Your receipt is in Me › Plan.", href: "/app/plan" });
      haptic("success");
      router.push("/app/plan/receipt");
    }, 1400);
  };

  return (
    <SubPage back="/app/plan" backLabel="Plans" title="Checkout">
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between rounded-[18px] bg-surface p-4 shadow-1">
          <span className="text-[15px] font-semibold text-ink">Providia Plus · monthly</span>
          <b className="text-[17px] text-ink tabular">{cur.price}</b>
        </div>

        <fieldset className="flex flex-col gap-2" disabled={busy}>
          <legend className="mb-2 text-sm font-[650] text-ink-3">Pay with</legend>
          {PAY_METHODS.map((m) => (
            <label
              key={m.id}
              className={cn(
                "flex cursor-pointer items-center gap-3.5 rounded-[18px] border-[1.5px] bg-surface p-4 transition-[border-color,box-shadow] duration-150",
                method === m.id ? "border-accent shadow-[0_0_0_4px_var(--pv-accent-soft)]" : "border-line hover:border-line-strong",
              )}
            >
              <input type="radio" name="pay" checked={method === m.id} onChange={() => setMethod(m.id)} className="size-5 shrink-0 accent-[var(--pv-accent)]" />
              <span className="min-w-0">
                <span className="block text-[17px] font-semibold text-ink">{m.title}</span>
                <span className="block text-sm text-ink-3">{m.sub}</span>
              </span>
            </label>
          ))}
        </fieldset>

        <Note icon={<Lock />}>Payments are handled by {PROVIDERS.payments.who}. Providia never sees or stores your card number.</Note>

        <div className="rounded-[18px] border-[1.5px] border-dashed border-line-strong">
          <div className="flex items-center gap-2 px-4 pt-3 text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">
            <FlaskConical aria-hidden className="size-4" strokeWidth={1.8} /> Demo
          </div>
          <Switch
            label="Simulate a declined payment"
            description="Nothing is charged either way. No card details are collected in this demo."
            checked={decline}
            onChange={setDecline}
          />
        </div>

        {!online && <Note tone="warning">You’re offline. Connect to pay. Nothing has been charged.</Note>}

        <div className="pt-2">
          <Button block loading={busy} disabled={!online} onClick={pay}>
            {busy ? `Waiting for ${PROVIDERS.payments.who}…` : `Pay ${cur.price}`}
          </Button>
          <p className="mt-2.5 text-center text-[13px] text-ink-3">
            Renews every month. Cancel anytime before your renewal date.
          </p>
        </div>
      </div>
    </SubPage>
  );
}
