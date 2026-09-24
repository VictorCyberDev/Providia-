import type { Metadata } from "next";
import { CreditCard } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SystemPage } from "@/components/system/SystemPage";

export const metadata: Metadata = { title: "Payment didn’t go through" };

/** 17.9 — payment failed (payments are simulated in the demo). */
export default function PaymentFailedPage() {
  return (
    <SystemPage
      tone="warn"
      icon={<CreditCard strokeWidth={1.8} />}
      title="Your payment didn’t go through"
      body="Your bank declined it. You haven’t been charged. Try another method, or bank transfer."
      actions={
        <>
          <Button href="/app/plan/checkout" block>
            Try another method
          </Button>
          <Button href="/app/support" variant="text" block>
            Contact support
          </Button>
        </>
      }
      footnote="Demo: payments are simulated. No card was contacted."
    />
  );
}
