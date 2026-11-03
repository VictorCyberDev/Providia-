"use client";
import { useEffect, useMemo } from "react";
import { Check, HelpCircle } from "lucide-react";
import { AuthPage } from "@/components/auth/AuthPage";
import { bestMatches } from "@/components/home/derive";
import { Button } from "@/components/ui/Button";
import { resultPrompt } from "@/domain/academic/terms";
import { daysLeft } from "@/components/opportunity/DeadlineChip";
import { countryName } from "@/data";
import { trackProduct } from "@/lib/product-events";
import type { Profile } from "@/lib/store";

/**
 * The first "aha": real matches straight after the three basics (NEW_ONBOARDING_V1). No profile-strength score,
 * no questionnaire. Each card says why it fits and names the ONE thing that would sharpen the match.
 */
export function FirstMatches({ profile, onDone }: { profile: Profile; onDone: (href: string) => void }) {
  const all = useMemo(() => bestMatches(profile, false, []).filter((m) => m.match.eligibility.state !== "not-eligible"), [profile]);
  const strong = all.filter((m) => (m.match.score ?? 0) >= 80);
  const top = all.slice(0, 3);
  useEffect(() => {
    if (all.length) trackProduct("first_matches_rendered", { found: Math.min(all.length, 99), strong: Math.min(strong.length, 99) });
    // once on mount; the milestone itself is de-duplicated per account
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!all.length) {
    return (
      <AuthPage back={false} title="We are still looking" subtitle="Nothing matched your country, level and course yet. Browse every open scholarship, and we will tell you when something fits." footer={<Button block onClick={() => onDone("/app/explore")}>Browse scholarships</Button>}>
        <span />
      </AuthPage>
    );
  }
  const prompt = resultPrompt(profile.country, profile.level || undefined);
  return (
    <AuthPage back={false} title={`We found ${all.length} ${all.length === 1 ? "opportunity" : "opportunities"} for you`} subtitle={strong.length ? `${strong.length} look especially strong.` : "Here are the ones that fit best so far."} footer={<Button block onClick={() => onDone("/app/explore")} data-testid="see-matches">See all my scholarships</Button>}>
      <ul className="space-y-3" data-testid="first-matches">
        {top.map(({ o, match }) => {
          const reasons = match.factors.filter((f) => f.value === "match").slice(0, 3);
          const unknown = match.factors.find((f) => f.value === "unknown");
          return (
            <li key={o.id} className="rounded-xl bg-surface p-4 shadow-1">
              <p className="text-[16px] font-[650] leading-5 text-ink">{o.title}</p>
              <p className="mt-0.5 text-[13px] text-ink-3">{o.provider} · {countryName(o.country)}</p>
              <p className="mt-2 text-[14px] text-ink-2">{o.amountText} · closes in {Math.max(0, daysLeft(o.deadline))} days</p>
              <ul className="mt-2 space-y-1">
                {reasons.map((f) => (
                  <li key={f.key} className="flex items-start gap-2 text-[14px] leading-5 text-ink-2"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-accent" /> {f.reason}</li>
                ))}
                {unknown && (
                  <li className="flex items-start gap-2 text-[14px] leading-5 text-ink-3"><HelpCircle aria-hidden className="mt-0.5 size-4 shrink-0" /> {unknown.key.toString().includes("academic") || unknown.key.toString().includes("cgpa") ? `${prompt.title} to verify one academic requirement.` : unknown.reason}</li>
                )}
              </ul>
              <div className="mt-3">
                <Button size="sm" variant="secondary" href={`/app/s/${o.slug}`}>Check full eligibility</Button>
              </div>
            </li>
          );
        })}
      </ul>
    </AuthPage>
  );
}
