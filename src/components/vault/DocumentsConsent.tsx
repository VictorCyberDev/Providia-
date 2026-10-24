"use client";
import { PROVIDERS } from "@/lib/company";
import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { docLabel } from "@/data";
import { actions } from "@/lib/store";

/**
 * Separate, explicit consent card before the first upload (ConsentMap · Documents & results):
 * what, why, where stored, who sees it, how long, how to delete. Same card as onboarding.
 */
export function DocumentsConsent({ type, onAgree, onCancel }: { type?: string | null; onAgree: () => void; onCancel: () => void }) {
  const [agree, setAgree] = useState(false);
  const what = type ? `Your ${docLabel(type).replace(" / NECO", "")} (photo or PDF) and what’s on it` : "The documents you choose to add (photo or PDF) and what’s on them";
  const rows: Array<[string, string]> = [
    ["What", what],
    ["Why", "To check scholarship requirements and attach it when you apply"],
    ["Where", `Private in your Vault, encrypted at rest by the storage provider, stored in the ${PROVIDERS.database.where}`],
    ["Who sees it", "Only you. Shared only when you attach it to an application"],
    ["How long", "Until you delete it, or 30 days after you close your account"],
    ["How to delete", "Open the document and tap Delete. It’s removed from all drafts immediately"],
  ];
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-accent-soft text-accent-soft-ink">
          <ShieldCheck aria-hidden className="size-6" strokeWidth={1.8} />
        </span>
        <p className="text-[15px] leading-[21px] text-ink-3">We ask once, before your first document. It’s separate from anything else you agreed to.</p>
      </div>
      <dl className="overflow-hidden rounded-md bg-surface-2">
        {rows.map(([k, v], i) => (
          <div key={k} className={`grid grid-cols-[104px_1fr] gap-3 px-4 py-3 ${i ? "border-t border-line" : ""}`}>
            <dt className="text-[13px] font-semibold uppercase tracking-[0.02em] text-ink-3">{k}</dt>
            <dd className="text-[15px] leading-[21px] text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      <label className="flex cursor-pointer items-start gap-3 rounded-md px-1 py-1">
        <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--pv-accent)]" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        <span>
          <span className="block text-[15px] font-medium text-ink">I agree to Providia storing my documents and results for this purpose</span>
          <span className="mt-0.5 block text-[13px] leading-5 text-ink-3">You can withdraw this and delete them anytime in Me › Privacy.</span>
        </span>
      </label>
      <div className="flex flex-col gap-2">
        <Button
          block
          disabled={!agree}
          onClick={() => {
            actions.setAccountConsent("documents", true, "consent-card");
            onAgree();
          }}
        >
          Continue
        </Button>
        <Button variant="text" block onClick={onCancel}>
          Not now
        </Button>
      </div>
    </div>
  );
}
