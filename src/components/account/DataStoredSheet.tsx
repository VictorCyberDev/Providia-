"use client";
import { Globe2, Laptop } from "lucide-react";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { Note } from "./SubPage";
import { countryName } from "@/data";

const PROCESSORS = [
  { what: "Hosting and database", who: "[HOSTING PROVIDER]", where: "[REGION]" },
  { what: "Email (codes, alerts, optional digest)", who: "[EMAIL PROVIDER]", where: "[REGION]" },
  { what: "AI drafting (only what you pick per draft)", who: "[AI PROVIDER]", where: "[REGION]" },
  { what: "Payments (Plus only)", who: "[PAYMENT PROVIDER]", where: "[REGION]" },
];

/** "Where your data is stored" — transfers under NDPA 2023 safeguards; demo honesty up top. */
export function DataStoredSheet({ open, onClose, country }: { open: boolean; onClose: () => void; country: string }) {
  const home = countryName(country || "NG");
  const ng = !country || country === "NG";
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Where your data is stored"
      footer={
        <Button block variant="secondary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <div className="space-y-4 text-[15px] leading-6 text-ink-2">
        <Note tone="accent" icon={<Laptop />}>
          <strong className="font-semibold">In this demo everything stays in this browser.</strong> Nothing you enter is sent to a server. The rest of this page describes the live service.
        </Note>
        <div className="flex items-start gap-3">
          <Globe2 aria-hidden className="mt-1 size-5 shrink-0 text-ink-3" strokeWidth={1.8} />
          <p>
            Your account is stored in <strong className="font-semibold text-ink">[REGION]</strong>. Our email and AI providers may process data outside {home} under
            safeguards required by {ng ? "the Nigeria Data Protection Act 2023" : "your local data protection law"}: contracts that bind them to our instructions,
            encryption in transit and at rest, and no use of your data for their own purposes.
          </p>
        </div>
        <div>
          <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">Processors</h3>
          <ul className="overflow-hidden rounded-md bg-surface-2 [&>*+*]:hairline-t">
            {PROCESSORS.map((p) => (
              <li key={p.what} className="px-3.5 py-3">
                <p className="text-[15px] font-medium text-ink">{p.what}</p>
                <p className="text-[13px] leading-5 text-ink-3">
                  {p.who} · {p.where}
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[13px] leading-5 text-ink-3">Placeholders until contracts are signed. We’ll tell you in the app before adding a new processor.</p>
        </div>
      </div>
    </Sheet>
  );
}
