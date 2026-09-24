"use client";
import { motion } from "framer-motion";
import { Check, Download, ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { StateView } from "@/components/ui/States";
import { SubPage } from "@/components/account/SubPage";
import { fmtDate } from "@/components/account/format";
import { downloadReceipt } from "@/components/plan/receipt";
import { useStore, type State } from "@/lib/store";
import { spring, useCalmMotion } from "@/lib/motion";

const selPlan = (s: State) => s.plan;
const selCountry = (s: State) => s.profile.country;
const selUser = (s: State) => s.user;

export default function ReceiptPage() {
  const plan = useStore(selPlan);
  const country = useStore(selCountry);
  const user = useStore(selUser);
  const calm = useCalmMotion();
  const r = plan.receipts[0];

  if (!r) {
    return (
      <SubPage back="/app/plan" backLabel="Plan" title="Receipt">
        <StateView icon={<ReceiptText />} title="No receipts yet" body="Receipts appear here after you pay for Plus." action={<Button href="/app/plan">See plans</Button>} />
      </SubPage>
    );
  }
  const next = plan.renewsAt ? fmtDate(plan.renewsAt, country) : "—";
  const rows: Array<[string, string]> = [
    ["Receipt", r.id],
    ["Amount", r.amount],
    ["Paid with", r.method],
    ["Next renewal", plan.cancelAt ? "Won’t renew" : next],
  ];

  return (
    <SubPage back="/app/plan" backLabel="Plan">
      <div className="flex flex-col items-center gap-3 pb-6 text-center">
        <motion.span
          aria-hidden
          initial={calm ? { opacity: 0 } : { scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={calm ? { duration: 0.1 } : spring.bouncy}
          className="grid size-[76px] place-items-center rounded-full bg-accent-soft text-accent-soft-ink"
        >
          <Check className="size-9" strokeWidth={2.2} />
        </motion.span>
        <h1 className="text-[28px] font-[720] leading-[33px] tracking-[-0.03em] text-ink">You’re on Plus</h1>
        <p className="text-[15px] text-ink-3">Unlimited drafts, the letter builder and unlimited Vault are unlocked.</p>
      </div>
      <dl className="overflow-hidden rounded-lg bg-surface shadow-1 [&>*+*]:hairline-t">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-4 px-4 py-3.5">
            <dt className="text-[15px] text-ink-3">{k}</dt>
            <dd className="text-[15px] font-semibold text-ink tabular">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 px-1 text-[13px] text-ink-3">Sample receipt · demo build. No money was taken.</p>
      <div className="mt-6 flex flex-col gap-2.5">
        <Button href="/app" block>
          Start using Plus
        </Button>
        <Button
          variant="text"
          block
          icon={<Download />}
          onClick={() => downloadReceipt(r, { name: user?.fullName ?? "", email: user?.email ?? "", cycle: plan.cycle, nextRenewal: next, date: fmtDate(r.at, country) })}
        >
          Download receipt
        </Button>
      </div>
    </SubPage>
  );
}
