"use client";

import { useState } from "react";
import { CountryChip, CountrySheet } from "@/components/auth/Country";
import { haptic } from "@/lib/haptics";
import { persistConfirmedCountry } from "@/lib/profile-country";
import { setState, useStore, type State } from "@/lib/store";

const selectProfile = (s: State) => s.profile;

/**
 * Non-blocking legacy-account prompt. New signups must confirm before account
 * completion; existing members keep app access and can confirm in context.
 */
export function CountryConfirmationNotice() {
  const profile = useStore(selectProfile);
  const [sheet, setSheet] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm(code: string, source: "ip" | "manual") {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await persistConfirmedCountry(code);
      setState((s) => ({
        ...s,
        profile: { ...s.profile, country: code, countrySource: source, countryConfirmed: true },
      }));
      haptic("success");
    } catch {
      setError("We couldn’t save your country. Check your connection and try again.");
      haptic("error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-label="Confirm your country" className="mx-auto w-full max-w-[var(--pv-content-max)] px-5 pt-3 sm:px-6 lg:px-10">
      <div className="flex flex-col gap-2 rounded-lg bg-surface-2 px-4 py-3 shadow-[inset_0_0_0_1px_var(--pv-line)] sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-[14px] font-semibold text-ink">Make your opportunities more relevant</p>
          <p className="text-[13px] leading-[18px] text-ink-3">Confirm where you’re currently studying or based. This does not determine your nationality or programme eligibility.</p>
        </div>
        <div className="flex shrink-0 flex-col items-start gap-1">
          <CountryChip
            status={profile.country ? "ready" : "failed"}
            code={profile.country}
            source={profile.countrySource}
            confirmed={profile.countryConfirmed === true}
            onChange={() => setSheet(true)}
            onConfirm={() => void confirm(profile.country, profile.countrySource)}
          />
          {saving && <p role="status" className="text-[12px] text-ink-3">Saving…</p>}
          {error && <p role="alert" className="max-w-xs text-[12px] leading-[16px] text-danger">{error}</p>}
        </div>
      </div>
      <CountrySheet
        open={sheet}
        onClose={() => setSheet(false)}
        value={profile.country}
        failed={!profile.country}
        onPick={(country) => void confirm(country.code, "manual")}
      />
    </section>
  );
}
