"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { CircleCheck, Loader2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { StateView } from "@/components/ui/States";
import { SubPage } from "@/components/account/SubPage";
import { authHeader } from "@/lib/supabase/client";
import { refreshPlan } from "@/lib/sync";
import { track } from "@/lib/analytics";

/** Where Paystack sends the student after paying: confirm on the server, then show the result. */
function Result() {
  const params = useSearchParams();
  const reference = params.get("reference") ?? params.get("trxref") ?? "";
  const [state, setState] = useState<"checking" | "ok" | "pending" | "failed">("checking");

  useEffect(() => {
    let off = false;
    void (async () => {
      for (let attempt = 0; attempt < 4 && !off; attempt++) {
        const res = await fetch(`/api/pay/verify?reference=${encodeURIComponent(reference)}`, { headers: await authHeader(), cache: "no-store" }).catch(() => null);
        const b = (await res?.json().catch(() => null)) as { ok?: boolean; reason?: string } | null;
        if (b?.ok) {
          await refreshPlan();
          track("checkout_success");
          if (!off) setState("ok");
          return;
        }
        if (b?.reason && !["unverified", "pending", "ongoing", "processing"].includes(b.reason)) {
          if (!off) setState("failed");
          return;
        }
        await new Promise((r) => setTimeout(r, 2500));
      }
      if (!off) setState("pending");
    })();
    return () => {
      off = true;
    };
  }, [reference]);

  if (state === "checking")
    return (
      <p className="flex items-center justify-center gap-2 py-16 text-[15px] text-ink-3" role="status">
        <Loader2 aria-hidden className="size-5 animate-spin" /> Confirming your payment with Paystack…
      </p>
    );
  if (state === "ok") return <StateView icon={<CircleCheck />} tone="accent" title="Plus is on" body="Thank you. Your receipt is on its way by email. Everything in Plus is unlocked." action={<Button href="/app">Go to Home</Button>} />;
  if (state === "pending")
    return <StateView icon={<Loader2 />} title="Still confirming" body="Paystack hasn’t confirmed the payment yet. This can take a few minutes for bank transfers. Plus turns on automatically when it does." action={<Button href="/app/plan">Back to Plan</Button>} />;
  return <StateView icon={<TriangleAlert />} tone="warning" title="The payment didn’t go through" body="You haven’t been charged for Plus. Try again, or use another method." action={<Button href="/app/plan/checkout">Try again</Button>} />;
}

export default function PaymentReturnPage() {
  return (
    <SubPage back="/app/plan" backLabel="Plan" title="Payment">
      <Suspense>
        <Result />
      </Suspense>
    </SubPage>
  );
}
