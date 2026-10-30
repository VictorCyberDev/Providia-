"use client";
import { useMemo, useState } from "react";
import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SubPage } from "@/components/account/SubPage";
import { bestMatches, profileStrength } from "@/components/home/derive";
import { authHeader } from "@/lib/supabase/client";
import { useStore, type State } from "@/lib/store";

const selProfile = (s: State) => s.profile;
const selVault = (s: State) => s.vault;
const selUser = (s: State) => s.user;
const selHidden = (s: State) => s.hidden;

/** Create and share an Opportunity Passport. The card shows counts only; the preview below is exactly what becomes public. */
export default function PassportPage() {
  const profile = useStore(selProfile);
  const vault = useStore(selVault);
  const user = useStore(selUser);
  const hidden = useStore(selHidden);
  const [first, setFirst] = useState(true);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [slug, setSlug] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const card = useMemo(() => {
    const scored = bestMatches(profile, true, hidden);
    const strength = profileStrength(profile, vault);
    const kinds = new Map<string, number>();
    for (const s of scored) if (s.o.type) kinds.set(s.o.type, (kinds.get(s.o.type) ?? 0) + 1);
    const top = [...kinds.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    return {
      displayName: first ? (user?.fullName ?? "").split(" ")[0] || null : null,
      readiness: strength.pct,
      matches: scored.length,
      strongMatches: scored.filter((s) => s.priority.fit === "strong").length,
      closingSoon: scored.filter((s) => s.priority.daysLeft <= 14).length,
      topCategory: top,
      improvementArea: strength.missing[0]?.label ?? null,
    };
  }, [profile, vault, hidden, user, first]);

  const create = async () => {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/passport", { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeader()) }, body: JSON.stringify(card) }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { ok?: boolean; slug?: string; path?: string; error?: string } | null;
    setBusy(false);
    if (!res?.ok || !body?.slug) return setError(body?.error === "rate_limited" ? "You have made 5 passports today. Try again tomorrow." : "Couldn’t create your passport. Sign in and try again.");
    setSlug(body.slug);
    setUrl(`${window.location.origin}${body.path}`);
  };
  const share = async () => {
    if (!url || !slug) return;
    await fetch("/api/passport", { method: "PATCH", headers: { "Content-Type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ slug, op: "shared" }) }).catch(() => null);
    if (navigator.share) await navigator.share({ title: "My Opportunity Passport", url }).catch(() => null);
    else await navigator.clipboard?.writeText(url).catch(() => null);
  };

  return (
    <SubPage title="Opportunity Passport" subtitle="A shareable summary of how ready you are. Counts only.">
      <section aria-label="What becomes public" className="flex flex-col gap-3 rounded-lg bg-surface p-5 shadow-1">
        <h2 className="text-[17px] font-bold">What becomes public</h2>
        <ul className="text-[15px] leading-6 text-ink-2">
          <li>Readiness: <strong>{card.readiness}/100</strong></li>
          <li>Matches: <strong>{card.matches}</strong> · strong: <strong>{card.strongMatches}</strong> · closing soon: <strong>{card.closingSoon}</strong></li>
          <li>Strongest area: {card.topCategory ?? "not shown"} · next improvement: {card.improvementArea ?? "not shown"}</li>
          <li>Name shown: {card.displayName ?? "none"}</li>
        </ul>
        <label className="flex items-center gap-2 text-[14px]">
          <input type="checkbox" checked={first} onChange={(e) => setFirst(e.target.checked)} /> Show my first name
        </label>
        <p className="text-[13px] text-ink-3">Never shown: email, full name, school, documents, grades, or what you applied to.</p>
        {!url ? (
          <Button onClick={() => void create()} loading={busy} disabled={!user}>
            {user ? "Create my passport" : "Sign in to create a passport"}
          </Button>
        ) : (
          <div className="flex flex-col gap-2">
            <a className="break-all text-[14px] underline" href={url}>{url}</a>
            <Button onClick={() => void share()} icon={<Share2 aria-hidden className="size-4" />}>Share</Button>
          </div>
        )}
        {error && <p role="alert" className="text-[14px] text-danger">{error}</p>}
      </section>
    </SubPage>
  );
}
