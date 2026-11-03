"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { getOpportunity } from "@/data";
import { resolveForApplication } from "@/lib/context-bridge";
import { useStore, type State } from "@/lib/store";
import type { RequirementType } from "@/domain/requirements/types";

const selProfile = (s: State) => s.profile;
const selSaved = (s: State) => s.saved;
const selApps = (s: State) => s.applications;
const selVault = (s: State) => s.vault;
const selCv = (s: State) => s.cv;
const selLetters = (s: State) => s.letters;

function Inner({ type }: { type: Extract<RequirementType, "cv" | "recommendation" | "personal_statement"> }) {
  const sp = useSearchParams();
  const oppId = sp.get("for");
  const profile = useStore(selProfile);
  const saved = useStore(selSaved);
  const applications = useStore(selApps);
  const vault = useStore(selVault);
  const cv = useStore(selCv);
  const letters = useStore(selLetters);
  const o = oppId ? getOpportunity(oppId) : undefined;
  if (!o) return null;
  const app = applications.find((a) => a.oppId === o.id) ?? null;
  const r = resolveForApplication({ profile, saved, applications, vault, cv, letters }, o, app).find((x) => x.requirement.type === type);
  if (!r) return null;
  const hasCv = Boolean(cv?.name?.trim());
  const text =
    type === "cv"
      ? r.status === "satisfied" || hasCv ? `${o.shortTitle} asks for a CV. You already have one, but check it is up to date.` : `${o.shortTitle} asks for a CV. You don't have one yet, so build it here.`
      : type === "recommendation"
        ? `${o.shortTitle} asks for ${r.requirement.quantity ?? 1} recommendation ${(r.requirement.quantity ?? 1) === 1 ? "letter" : "letters"}. ${r.reason}`
        : `${o.shortTitle} asks for a personal statement. ${r.reason}`;
  return (
    <aside aria-label="Why you are here" className="mx-auto mb-4 max-w-xl rounded-xl bg-accent-soft p-4 text-[14px] leading-5 text-accent-soft-ink" data-testid="requirement-banner">
      <p>{text}</p>
      {r.certainty !== "confirmed" && <p className="mt-1 text-[13px]">Not confirmed for this scholarship. Check the official page.</p>}
      <p className="mt-2"><Link href={app ? `/app/applications/${app.id}` : `/app/s/${o.slug}`} className="font-semibold underline">Back to {o.shortTitle}</Link></p>
    </aside>
  );
}

/** Shown at the top of a tool opened FROM a requirement (?for=<scholarship>): why the person is here, and the way back. */
export function RequirementBanner(props: { type: Extract<RequirementType, "cv" | "recommendation" | "personal_statement"> }) {
  return (
    <Suspense>
      <Inner {...props} />
    </Suspense>
  );
}
