"use client";
import { useSyncExternalStore } from "react";
import { CURRENCIES, RATES_DATE, convertText, setCurrency, useCurrency, type Currency } from "@/lib/currency";
import { cn } from "@/lib/cn";

/** Text with every money amount shown in the chosen currency (original in brackets), e.g. "≈ $1,120 (€992)/month". */
export function MoneyText({ text }: { text: string }) {
  const to = useCurrency();
  const pieces = convertText(text, to);
  return (
    <>
      {pieces.map((p, i) =>
        p.converted ? (
          <span key={i} title={`${p.converted.original} converted at the ${RATES_DATE} exchange rate`} data-money>
            ≈ {p.converted.value}
            <span className="text-ink-3"> ({p.converted.original})</span>
          </span>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

// Stable subscription lets the native select stay disabled during server rendering
// without a setState-in-effect hydration cycle (React 19 lint and SSR safe).
const subscribeHydration = () => () => {};

/** Compact currency picker: USD, GBP, EUR, NGN. Remembered on this device. */
export function CurrencySwitch({ className }: { className?: string }) {
  const c = useCurrency();
  // Do not permit interaction before React attaches the change handler. A pre-hydration
  // native selection would otherwise appear to succeed without updating MoneyText.
  const hydrated = useSyncExternalStore(subscribeHydration, () => true, () => false);
  return (
    <label className={cn("relative inline-flex items-center", className)}>
      <span className="sr-only">Show amounts in</span>
      <select
        value={c}
        onChange={(e) => setCurrency(e.target.value as Currency)}
        disabled={!hydrated}
        data-hydrated={hydrated ? "true" : "false"}
        className="h-9 appearance-none rounded-full bg-surface-2 pl-3 pr-7 text-[14px] font-semibold text-ink-2 hover:bg-surface-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        data-testid="currency-switch"
      >
        {CURRENCIES.map((x) => (
          <option key={x.code} value={x.code}>
            {x.symbol} {x.code}
          </option>
        ))}
      </select>
      <span aria-hidden className="pointer-events-none absolute right-2.5 text-[10px] text-ink-3">
        ▼
      </span>
    </label>
  );
}
