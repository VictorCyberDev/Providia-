"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Segmented";
import { StateView } from "@/components/ui/States";
import { toast } from "@/components/ui/Toast";
import { SubPage } from "@/components/account/SubPage";
import { fmtDay } from "@/components/account/format";
import { setState, useStore, type State } from "@/lib/store";

const selPlan = (s: State) => s.plan;
const selCountry = (s: State) => s.profile.country;
const REASONS = ["Too expensive", "Got my scholarship", "Not using it", "Something else"];

export default function CancelPlanPage() {
  const router = useRouter();
  const plan = useStore(selPlan);
  const country = useStore(selCountry);
  const [reason, setReason] = useState<string | null>(null);

  if (plan.tier !== "plus" || plan.cancelAt) {
    return (
      <SubPage back="/app/plan" backLabel="Plan" title="Cancel Plus">
        <StateView
          title={plan.tier !== "plus" ? "You’re on Free" : "Already cancelled"}
          body={plan.cancelAt ? `You keep Plus until ${fmtDay(plan.cancelAt, country)}.` : "There’s nothing to cancel."}
          action={<Button href="/app/plan">Back to Plan</Button>}
        />
      </SubPage>
    );
  }

  const until = plan.renewsAt ? fmtDay(plan.renewsAt, country) : "your renewal date";
  const cancel = () => {
    setState((s) => ({ ...s, plan: { ...s.plan, cancelAt: s.plan.renewsAt ?? Date.now() } }));
    toast(`Cancelled. You keep Plus until ${until}.`);
    router.push("/app/plan");
  };

  return (
    <SubPage back="/app/plan" backLabel="Plan" title="Cancel Providia Plus?">
      <p className="-mt-3 mb-6 text-base leading-[23px] text-ink-3">
        You keep Plus until <b className="font-semibold text-ink">{until}</b>. After that you’re on Free, and nothing is deleted.
      </p>
      <fieldset>
        <legend className="mb-3 text-sm font-[650] text-ink-3">Mind telling us why? (optional)</legend>
        <div className="flex flex-wrap gap-2">
          {REASONS.map((r) => (
            <Chip key={r} active={reason === r} onClick={() => setReason(reason === r ? null : r)}>
              {r}
            </Chip>
          ))}
        </div>
      </fieldset>
      <div className="mt-8 flex flex-col gap-2.5">
        <Button block variant="danger" onClick={cancel}>
          Cancel plan
        </Button>
        <Button block variant="text" href="/app/plan">
          Keep Plus
        </Button>
      </div>
    </SubPage>
  );
}
