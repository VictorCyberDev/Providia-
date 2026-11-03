"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { allCountries } from "@/components/auth/countries";
import { Button } from "@/components/ui/Button";
import { countryName } from "@/data";
import { resultExperience } from "@/domain/academic/terms";
import { completenessOf } from "@/domain/context/completeness";
import { contextFromState } from "@/lib/context-bridge";
import { applyUserCorrection } from "@/lib/profile-context";
import { trackProduct } from "@/lib/product-events";
import { setState, useStore, type State } from "@/lib/store";

const selProfile = (s: State) => s.profile;
const selSaved = (s: State) => s.saved;
const selApps = (s: State) => s.applications;
const selVault = (s: State) => s.vault;

/**
 * What Providia knows about you, why it uses each thing, and how to correct it. Corrections apply at once and everything
 * derived (matches, next steps, readiness) recomputes from the profile.
 */
export function ProfileKnowledge() {
  const profile = useStore(selProfile);
  const saved = useStore(selSaved);
  const applications = useStore(selApps);
  const vault = useStore(selVault);
  const ctx = useMemo(() => contextFromState({ profile, saved, applications, vault }), [profile, saved, applications, vault]);
  const done = completenessOf(ctx);
  const [editing, setEditing] = useState<null | "edu" | "res">(null);
  const exp = resultExperience(profile.country, profile.level || undefined);
  const edu = ctx.education.educationCountry;

  const rows: Array<{ key: string; label: string; value: string; why: string; action?: React.ReactNode }> = [
    { key: "edu", label: "Education country", value: edu ? `${countryName(edu.value)}${edu.confidence === "confirmed" ? "" : " (please confirm)"}` : "Not set", why: "Used to understand your grading system, academic documents and local education requirements.",
      action: <Button size="sm" variant="secondary" onClick={() => setEditing(editing === "edu" ? null : "edu")}>{editing === "edu" ? "Close" : "Change"}</Button> },
    { key: "level", label: "Level and course", value: [profile.level, profile.course].filter(Boolean).join(" · ") || "Not set", why: "Used to find scholarships open to your level and field.", action: <Link href="/onboarding" className="inline-flex min-h-11 items-center text-[14px] font-semibold text-accent-soft-ink hover:underline">Change</Link> },
    { key: "cit", label: "Citizenship", value: ctx.identity.citizenshipCountries ? ctx.identity.citizenshipCountries.value.map(countryName).join(", ") : "Not set", why: "Used because many scholarships have nationality requirements." },
    { key: "loc", label: "Where you live", value: ctx.environment.residenceCountry && ctx.environment.residenceCountry.source !== "ip" ? countryName(ctx.environment.residenceCountry.value) : "Not set", why: "Used for local opportunities, time zones and currency. It never changes your education system." },
    { key: "res", label: exp.term, value: ctx.education.academicResult?.displayLabel ?? "Not added", why: `Used to check academic eligibility and rank opportunities. Providia keeps your ${exp.term} exactly as your school reports it.`, action: <Link href="/app/tools/cgpa" className="inline-flex min-h-11 items-center text-[14px] font-semibold text-accent-soft-ink hover:underline">{ctx.education.academicResult ? "Update" : "Add"}</Link> },
    { key: "dest", label: "Destinations", value: ctx.destinations.preferredCountries.length ? ctx.destinations.preferredCountries.map(countryName).join(", ") : "Anywhere", why: "Used to rank scholarships by where you would like to study.", action: <Link href="/app/me/goals" className="inline-flex min-h-11 items-center text-[14px] font-semibold text-accent-soft-ink hover:underline">Change</Link> },
    { key: "docs", label: "Documents", value: ctx.progress.documentsAvailable.length ? `${ctx.progress.documentsAvailable.length} added` : "None yet", why: "Added only when an application needs them. Stored privately.", action: <Link href="/app/vault" className="inline-flex min-h-11 items-center text-[14px] font-semibold text-accent-soft-ink hover:underline">Open</Link> },
  ];

  return (
    <section aria-labelledby="pk-title" className="mb-8 rounded-xl bg-surface p-5 shadow-1" data-testid="profile-knowledge">
      <h2 id="pk-title" className="text-[20px] font-[700] tracking-[-0.02em] text-ink">What Providia knows about you</h2>
      <p className="mt-1 text-[15px] text-ink-2">{done.headline}</p>
      {done.next.length > 0 && (
        <ul className="mt-2 space-y-1">
          {done.next.map((n) => (
            <li key={n.key}><Link href={n.route} className="inline-flex min-h-11 items-center text-[14px] font-semibold text-accent-soft-ink hover:underline">{n.text}</Link></li>
          ))}
        </ul>
      )}
      <ul className="mt-3 divide-y divide-line">
        {rows.map((r) => (
          <li key={r.key} className="py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><p className="text-[13px] text-ink-3">{r.label}</p><p className="text-[15px] font-[600] text-ink">{r.value}</p></div>
              {r.action}
            </div>
            <p className="mt-1 text-[13px] leading-5 text-ink-3"><span className="font-semibold text-ink-2">Why Providia uses this:</span> {r.why}</p>
            {r.key === "edu" && editing === "edu" && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label htmlFor="pk-country" className="sr-only">Education country</label>
                <select id="pk-country" defaultValue={profile.country} onChange={(e) => {
                  if (!e.target.value) return;
                  setState((s) => ({ ...s, profile: applyUserCorrection(s.profile, "educationCountry", e.target.value) }));
                  trackProduct("education_country_confirmed", { source: "profile" });
                  setEditing(null);
                }} className="min-h-11 rounded-md border border-line bg-surface px-3 text-[15px] text-ink">
                  <option value="">Choose a country</option>
                  {allCountries().map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                </select>
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[13px]"><Link href="/app/help/how-it-works" className="font-semibold text-accent-soft-ink underline">How Providia works</Link></p>
    </section>
  );
}
