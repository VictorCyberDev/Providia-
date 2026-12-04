"use client";

import Link from "next/link";
import { AlertTriangle, CheckCircle2, ChevronRight, FileCheck2, FolderLock, UserRoundCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/States";
import { ProofOfSkill } from "./ProofOfSkill";
import { buildApplicationPassport, type PassportEvidenceItem } from "@/lib/intel/passport";
import { useHydrated, useStore, type State } from "@/lib/store";

const selProfile = (s: State) => s.profile;
const selVault = (s: State) => s.vault;
const selCv = (s: State) => s.cv;

const tone = {
  known: { text: "Ready", icon: CheckCircle2, cls: "text-success" },
  missing: { text: "Missing", icon: AlertTriangle, cls: "text-warning" },
  "review-age": { text: "Review", icon: AlertTriangle, cls: "text-warning" },
} as const;

export function ApplicationPassportView() {
  const hydrated = useHydrated();
  const profile = useStore(selProfile);
  const vault = useStore(selVault);
  const cv = useStore(selCv);

  if (!hydrated) return <PassportSkeleton />;

  const passport = buildApplicationPassport(profile, vault, cv);

  return (
    <div className="mx-auto max-w-2xl" data-testid="application-passport">
      <header className="mb-5 pt-2 lg:mb-8">
        <p className="mb-2 text-[13px] font-semibold uppercase tracking-[0.12em] text-accent">Application Passport</p>
        <h1 className="text-[34px] font-[720] leading-10 tracking-[-0.03em] text-ink">Your reusable application evidence</h1>
        <p className="mt-2 max-w-xl text-[15px] leading-6 text-ink-3">
          A private view of facts and documents you already gave Providia. Ready means present — not verified, accepted, or guaranteed to satisfy an application.
        </p>
      </header>

      <section className="mb-5 grid grid-cols-3 gap-2" aria-label="Passport summary">
        <Summary value={passport.known} label="ready" />
        <Summary value={passport.missing} label="missing" />
        <Summary value={passport.reviewAge} label="review" />
      </section>

      <section className="mb-6" aria-labelledby="passport-facts">
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 id="passport-facts" className="text-[15px] font-semibold text-ink">Profile facts</h2>
          <Button href="/onboarding" variant="secondary" size="sm">Update</Button>
        </div>
        <EvidenceList items={passport.facts} />
      </section>

      <section className="mb-6" aria-labelledby="passport-documents">
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 id="passport-documents" className="text-[15px] font-semibold text-ink">Reusable documents</h2>
          <Button href="/app/vault" variant="secondary" size="sm" icon={<FolderLock />}>Vault</Button>
        </div>
        <EvidenceList items={passport.documents} />
      </section>

      <ProofOfSkill />

      <div className="rounded-[18px] border border-line bg-surface-2 px-4 py-4 text-[13px] leading-5 text-ink-3">
        <div className="flex gap-3">
          <FileCheck2 aria-hidden className="mt-0.5 size-5 shrink-0 text-accent" />
          <p>
            “Review” is only an age reminder for a file added more than a year ago. Providia does not assume the document expired. Always confirm the current requirement on the official funding page.
          </p>
        </div>
      </div>

      <div className="mt-6">
        <Button href="/app/applications" block icon={<UserRoundCheck />}>Open Funding Command Center</Button>
      </div>
    </div>
  );
}

function Summary({ value, label }: { value: number; label: string }) {
  return (
    <div className="rounded-[16px] bg-surface px-3 py-4 text-center shadow-1">
      <p className="text-[24px] font-[720] tabular-nums text-ink">{value}</p>
      <p className="mt-0.5 text-[12px] font-medium text-ink-3">{label}</p>
    </div>
  );
}

function EvidenceList({ items }: { items: PassportEvidenceItem[] }) {
  return (
    <ul className="overflow-hidden rounded-[20px] bg-surface shadow-1">
      {items.map((item, index) => {
        const t = tone[item.status];
        const Icon = t.icon;
        return (
          <li key={item.key} className={index ? "border-t border-line" : ""}>
            <Link href={item.href} className="flex min-h-[68px] items-center gap-3 px-4 py-3 hover:bg-surface-2 focus-visible:outline-offset-[-4px]">
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <span className="block text-[15px] font-[600] text-ink">{item.label}</span>
                <span className="mt-0.5 block text-[13px] leading-[18px] text-ink-3">{item.value ?? "Not added yet"}</span>
                {item.note && <span className="mt-1 block text-[12px] leading-[17px] text-warning">{item.note}</span>}
              </span>
              <span className={`flex shrink-0 items-center gap-1.5 text-[12px] font-semibold ${t.cls}`}>
                <Icon aria-hidden className="size-4" /> {t.text}
              </span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-3" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function PassportSkeleton() {
  return (
    <div className="mx-auto max-w-2xl" aria-busy="true" aria-label="Loading Application Passport">
      <Skeleton className="h-10 w-72" />
      <Skeleton className="mt-3 h-5 w-full" />
      <div className="mt-6 grid grid-cols-3 gap-2">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 rounded-[16px]" />)}
      </div>
      <Skeleton className="mt-6 h-72 rounded-[20px]" />
    </div>
  );
}
