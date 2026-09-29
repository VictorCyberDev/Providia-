"use client";
import { Gift } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { StateView } from "@/components/ui/States";
import { SubPage } from "@/components/account/SubPage";
import { PLUS } from "@/lib/company";
import { useStore, type State } from "@/lib/store";

const selTier = (s: State) => s.plan.tier;

/**
 * Plus checkout. Card, bank transfer and USSD payments go live with Paystack; until the Paystack keys are
 * set, nobody can be charged, so this page says so and points to the free route (inviting friends).
 */
export default function CheckoutPage() {
  const tier = useStore(selTier);
  if (tier === "plus")
    return (
      <SubPage back="/app/plan" backLabel="Plan" title="Checkout">
        <StateView title="You’re already on Plus" body="Manage your plan from Plan." action={<Button href="/app/plan">Manage plan</Button>} />
      </SubPage>
    );
  return (
    <SubPage back="/app/plan" backLabel="Plan" title="Providia Plus">
      <StateView
        icon={<Gift />}
        tone="accent"
        title="Plus payments open very soon"
        body={`Plus will be ${PLUS.label} a month, paid by card, bank transfer or USSD. You can already get Plus free for ${PLUS.referralRewardMonths} months by inviting friends.`}
        action={<Button href="/app/invite">Invite friends</Button>}
      />
    </SubPage>
  );
}
