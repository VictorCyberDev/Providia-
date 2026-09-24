"use client";
import { useState } from "react";
import { Check, CreditCard, Gem, ReceiptText, Repeat, XCircle } from "lucide-react";
import { Group } from "@/components/ui/Card";
import { ListRow } from "@/components/ui/ListRow";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Sheet } from "@/components/ui/Sheet";
import { toast } from "@/components/ui/Toast";
import { SubPage } from "@/components/account/SubPage";
import { fmtDate, fmtDay } from "@/components/account/format";
import { CARD_LAST4, currencyFor, FREE_FEATURES, PAY_METHODS, PLUS_FEATURES } from "@/components/plan/pricing";
import { downloadReceipt } from "@/components/plan/receipt";
import { setState, useStore, type State } from "@/lib/store";
import { cn } from "@/lib/cn";

const selPlan = (s: State) => s.plan;
const selCountry = (s: State) => s.profile.country;
const selUser = (s: State) => s.user;
const I = { strokeWidth: 1.8, "aria-hidden": true } as const;
const patchPlan = (p: Partial<State["plan"]>) => setState((s) => ({ ...s, plan: { ...s.plan, ...p } }));

export default function PlanPage() {
  const plan = useStore(selPlan);
  return plan.tier === "plus" ? <ManagePlan /> : <Compare />;
}

/* ---------- 14.1 Pricing (local currency) ---------- */

function Compare() {
  const plan = useStore(selPlan);
  const country = useStore(selCountry);
  const cur = currencyFor(country);
  const yearly = plan.cycle === "yearly";
  return (
    <SubPage title="Free finds. Plus helps you win." wide>
      <div role="radiogroup" aria-label="Billing" className="mb-5 grid grid-cols-2 gap-1 rounded-[14px] bg-surface-2 p-1 sm:max-w-sm">
        {(["monthly", "yearly"] as const).map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={plan.cycle === c}
            onClick={() => patchPlan({ cycle: c })}
            className={cn("h-11 rounded-[10px] text-sm font-semibold transition-colors", plan.cycle === c ? "bg-surface text-ink shadow-1" : "text-ink-3 hover:text-ink-2")}
          >
            {c === "monthly" ? "Monthly" : "Yearly · save [X]%"}
          </button>
        ))}
      </div>

      <div className="grid gap-3 md:grid-cols-2 md:gap-4">
        <section aria-labelledby="free" className="flex flex-col gap-2.5 rounded-lg bg-surface p-[18px] shadow-1">
          <div className="flex items-baseline justify-between">
            <h2 id="free" className="text-lg font-bold text-ink">
              Free
            </h2>
            <span className="text-[15px] text-ink-3 tabular">{cur.zero}</span>
          </div>
          <Features items={FREE_FEATURES} />
          <Badge className="mt-1 self-start">Your plan</Badge>
        </section>
        <section aria-labelledby="plus" className="flex flex-col gap-2.5 rounded-lg bg-ink p-[18px] text-ink-inverse shadow-2 dark:bg-surface-2 dark:text-ink dark:shadow-[inset_0_0_0_1.5px_var(--pv-accent)]">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="plus" className="text-lg font-bold">
              Providia Plus
            </h2>
            <span className="text-xl font-[720] tabular">
              {cur.price}
              <span className="text-[13px] font-medium opacity-70">/{yearly ? "year" : "month"}</span>
            </span>
          </div>
          <Features items={PLUS_FEATURES} inverse />
        </section>
      </div>

      <p className="mt-4 text-center text-[13px] text-ink-3 md:text-left">{cur.note} Cancel anytime in two taps.</p>

      <div className="mt-6 md:max-w-sm">
        <Button block href="/app/plan/checkout" icon={<Gem />}>
          Try Plus
        </Button>
      </div>
    </SubPage>
  );
}

function Features({ items, inverse }: { items: string[]; inverse?: boolean }) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((f) => (
        <li key={f} className={cn("flex gap-2 text-sm leading-5", inverse ? "opacity-80" : "text-ink-2")}>
          <Check aria-hidden className={cn("mt-px size-4 shrink-0", inverse ? "dark:text-accent" : "text-accent")} strokeWidth={2.2} />
          {f}
        </li>
      ))}
    </ul>
  );
}

/* ---------- 14.4 Manage plan ---------- */

function ManagePlan() {
  const plan = useStore(selPlan);
  const country = useStore(selCountry);
  const user = useStore(selUser);
  const cur = currencyFor(country);
  const [sheet, setSheet] = useState<null | "method" | "receipts" | "switch">(null);
  const renew = plan.renewsAt ? fmtDate(plan.renewsAt, country) : "—";
  const lastMethod = plan.receipts[0]?.method ?? `Card •••• ${CARD_LAST4}`;
  const other = plan.cycle === "monthly" ? "yearly" : "monthly";

  return (
    <SubPage title="Your plan">
      <div className="flex flex-col gap-6">
        <section className="rounded-lg bg-surface p-[18px] shadow-1">
          <div className="flex items-center gap-3">
            <span aria-hidden className="grid size-11 place-items-center rounded-[12px] bg-gold-soft text-gold">
              <Gem className="size-[22px]" strokeWidth={1.8} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[17px] font-semibold text-ink">Providia Plus · {plan.cycle}</p>
              <p className="text-sm text-ink-3">
                {plan.cancelAt ? `Ends ${renew} · you won’t be charged again` : `Renews ${renew} · ${lastMethod}`}
              </p>
            </div>
          </div>
          {plan.cancelAt && (
            <div className="mt-4 space-y-3 rounded-md bg-surface-2 p-3.5">
              <p className="text-sm leading-5 text-ink-2">
                You keep Plus until {fmtDay(plan.cancelAt, country)}. After that you’re on Free, and nothing is deleted.
              </p>
              <Button
                size="md"
                block
                onClick={() => {
                  patchPlan({ cancelAt: null });
                  toast("Plus will renew as normal");
                }}
              >
                Keep Plus
              </Button>
            </div>
          )}
        </section>

        <Group>
          <ListRow icon={<CreditCard {...I} />} title="Change payment method" subtitle={lastMethod} onClick={() => setSheet("method")} />
          <ListRow
            icon={<ReceiptText {...I} />}
            title="Receipts"
            subtitle={`${plan.receipts.length} receipt${plan.receipts.length === 1 ? "" : "s"}`}
            onClick={() => setSheet("receipts")}
          />
          {!plan.cancelAt && <ListRow icon={<Repeat {...I} />} title={`Switch to ${other}`} subtitle={other === "yearly" ? "Save [X]%" : "Pay month by month"} onClick={() => setSheet("switch")} />}
          {!plan.cancelAt && <ListRow icon={<XCircle {...I} />} title="Cancel plan" subtitle="One screen. Nothing is deleted." href="/app/plan/cancel" />}
        </Group>

        <p className="px-1 text-[13px] leading-5 text-ink-3">
          {cur.note} Payments are handled by [PAYMENT PROVIDER]. Providia never sees or stores your card number.
        </p>
      </div>

      <Sheet open={sheet === "method"} onClose={() => setSheet(null)} title="Change payment method" description="You’ll confirm the new method with [PAYMENT PROVIDER]. Demo: nothing is collected.">
        <ul className="space-y-2">
          {PAY_METHODS.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => {
                  setState((s) => ({
                    ...s,
                    plan: { ...s.plan, receipts: s.plan.receipts.length ? [{ ...s.plan.receipts[0]!, method: m.receipt }, ...s.plan.receipts.slice(1)] : s.plan.receipts },
                  }));
                  toast(`Payment method: ${m.receipt} (simulated)`);
                  setSheet(null);
                }}
                className="flex w-full items-center gap-3 rounded-[18px] border-[1.5px] border-line bg-surface p-4 text-left hover:border-line-strong"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] font-semibold text-ink">{m.title}</span>
                  <span className="block text-sm text-ink-3">{m.sub}</span>
                </span>
                {lastMethod === m.receipt && <Badge tone="accent">Current</Badge>}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>

      <Sheet open={sheet === "receipts"} onClose={() => setSheet(null)} title="Receipts" description="Kept for as long as tax law requires, even if you delete your account.">
        {plan.receipts.length === 0 ? (
          <p className="py-6 text-center text-[15px] text-ink-3">No receipts yet.</p>
        ) : (
          <ul className="overflow-hidden rounded-md bg-surface-2 [&>*+*]:hairline-t">
            {plan.receipts.map((r) => (
              <li key={r.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-medium text-ink tabular">{r.id}</p>
                  <p className="text-[13px] text-ink-3">
                    {fmtDate(r.at, country)} · {r.amount} · {r.method}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    downloadReceipt(r, { name: user?.fullName ?? "", email: user?.email ?? "", cycle: plan.cycle, nextRenewal: renew, date: fmtDate(r.at, country) })
                  }
                >
                  Download
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>

      <Sheet
        open={sheet === "switch"}
        onClose={() => setSheet(null)}
        size="sm"
        title={`Switch to ${other}?`}
        description={`It starts at your next renewal on ${renew}. Until then nothing changes.`}
        footer={
          <div className="flex flex-col gap-2.5">
            <Button
              block
              onClick={() => {
                patchPlan({ cycle: other });
                toast(`You’ll switch to ${other} on ${renew}`);
                setSheet(null);
              }}
            >
              Switch to {other} · {cur.price}/{other === "yearly" ? "year" : "month"}
            </Button>
            <Button block variant="text" onClick={() => setSheet(null)}>
              Not now
            </Button>
          </div>
        }
      />
    </SubPage>
  );
}
