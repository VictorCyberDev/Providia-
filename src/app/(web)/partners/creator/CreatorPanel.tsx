"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { authHeader } from "@/lib/supabase/client";

type CreatorStatus = "prospect" | "invited" | "applied" | "active" | "paused" | "rejected";

type CreatorOverview = {
  ok: boolean;
  applied: boolean;
  creator?: {
    name: string;
    platform: string | null;
    profileUrl: string | null;
    country: string | null;
    audienceSize: number | null;
    audienceEvidence: string | null;
    status: CreatorStatus;
    code: string | null;
    commissionBps: number;
    createdAt: string;
  };
  dashboard?: {
    signups: number;
    paidReferrals: number;
    commissions: Record<string, { held: number; approved: number; paid: number }>;
  } | null;
};

const STATUS_TEXT: Record<CreatorStatus, string> = {
  prospect: "The Providia team has this creator record under review.",
  invited: "You have been invited to the creator programme. The Providia team will activate the record after review.",
  applied: "Your creator application is with the Providia team. A person reviews every application before activation.",
  active: "Your creator partnership is active.",
  paused: "Your creator partnership is paused. You can resume it below.",
  rejected: "This creator application was not approved.",
};

const money = (currency: string, minor: number) => {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(minor / 100);
  } catch {
    return `${currency} ${(minor / 100).toLocaleString()}`;
  }
};

/** Creator home: apply once, see human-review status, copy the tracked referral link and read aggregate commercial results. */
export function CreatorPanel() {
  const [state, setState] = useState<"loading" | "signed-out" | "offline" | "ready">("loading");
  const [data, setData] = useState<CreatorOverview | null>(null);
  const [message, setMessage] = useState("");
  const [origin, setOrigin] = useState("https://providia.app");
  const [form, setForm] = useState({ name: "", platform: "", profileUrl: "", country: "", audienceSize: "", audienceEvidence: "", code: "" });

  const load = useCallback(async () => {
    const headers = await authHeader();
    if (!headers.Authorization) return setState("signed-out");
    const response = await fetch("/api/partners/creators", { headers }).catch(() => null);
    if (!response || response.status === 503) return setState("offline");
    if (response.status === 401) return setState("signed-out");
    if (!response.ok) return setState("offline");
    setData((await response.json()) as CreatorOverview);
    setState("ready");
  }, []);

  useEffect(() => {
    setOrigin(window.location.origin); // eslint-disable-line react-hooks/set-state-in-effect -- browser origin is unavailable during SSR
    void load();
  }, [load]);

  const submit = async () => {
    setMessage("");
    const audienceSize = form.audienceSize.trim() ? Number(form.audienceSize) : undefined;
    const response = await fetch("/api/partners/creators", {
      method: "POST",
      headers: { ...(await authHeader()), "Content-Type": "application/json" },
      body: JSON.stringify({
        name: form.name.trim(),
        platform: form.platform.trim(),
        profileUrl: form.profileUrl.trim(),
        country: form.country.trim() || undefined,
        audienceSize: Number.isFinite(audienceSize) ? audienceSize : undefined,
        audienceEvidence: form.audienceEvidence.trim() || undefined,
        code: form.code.trim(),
      }),
    }).catch(() => null);
    const payload = response ? ((await response.json().catch(() => ({}))) as { error?: string }) : {};
    if (!response?.ok) {
      setMessage(payload.error === "code_taken" ? "That referral code is already in use. Choose another." : payload.error === "already_applied" ? "This account already has a creator application." : "That did not work. Check the fields and try again.");
      return;
    }
    setMessage("Application sent for review.");
    await load();
  };

  const transition = async (status: "active" | "paused") => {
    setMessage("");
    const response = await fetch("/api/partners/creators", {
      method: "PATCH",
      headers: { ...(await authHeader()), "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    }).catch(() => null);
    setMessage(response?.ok ? (status === "paused" ? "Creator partnership paused." : "Creator partnership resumed.") : "That status change was not allowed.");
    if (response?.ok) await load();
  };

  const copy = (value: string) => void navigator.clipboard?.writeText(value).then(() => setMessage("Referral link copied."), () => setMessage("Could not copy in this browser."));

  if (state === "loading") return <p className="text-ink-3">Loading…</p>;
  if (state === "offline") return <p className="text-ink-3">Creator tools are not available right now.</p>;
  if (state === "signed-out") {
    return (
      <p className="text-ink-2">
        <Link className="font-semibold text-accent-soft-ink underline" href="/login?next=/partners/creator">Sign in</Link> to apply or see your creator dashboard.
      </p>
    );
  }

  const creator = data?.creator;
  const dashboard = data?.dashboard;
  const referralUrl = creator?.code ? `${origin}/?ref=${creator.code}` : null;

  return (
    <div className="flex flex-col gap-6">
      <p role="status" aria-live="polite" className="min-h-5 text-[14px] text-ink-2">{message}</p>

      {!data?.applied && (
        <form
          className="grid gap-4 rounded-lg bg-surface p-5 shadow-1"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div>
            <h2 className="text-[19px] font-[650]">Apply as a creator</h2>
            <p className="mt-1 text-[14px] text-ink-3">Applications are reviewed by a person. Commission stays at 0% until the Providia team activates the partnership and sets a rate.</p>
          </div>
          <label className="grid gap-1 text-[14px]">Creator or channel name<input className="h-11 rounded-md border border-line-strong bg-surface px-3" required minLength={2} maxLength={200} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="grid gap-1 text-[14px]">Main platform<input className="h-11 rounded-md border border-line-strong bg-surface px-3" required minLength={2} maxLength={60} placeholder="YouTube, TikTok, Instagram…" value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value })} /></label>
          <label className="grid gap-1 text-[14px]">Public profile URL<input className="h-11 rounded-md border border-line-strong bg-surface px-3" required type="url" pattern="https?://.*" maxLength={300} placeholder="https://…" value={form.profileUrl} onChange={(e) => setForm({ ...form, profileUrl: e.target.value })} /></label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1 text-[14px]">Country code (optional)<input className="h-11 rounded-md border border-line-strong bg-surface px-3 uppercase" maxLength={2} pattern="[A-Za-z]{2}" placeholder="NG" value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} /></label>
            <label className="grid gap-1 text-[14px]">Public audience size (optional)<input className="h-11 rounded-md border border-line-strong bg-surface px-3" type="number" min={0} step={1} value={form.audienceSize} onChange={(e) => setForm({ ...form, audienceSize: e.target.value })} /></label>
          </div>
          <label className="grid gap-1 text-[14px]">Audience evidence (optional)<input className="h-11 rounded-md border border-line-strong bg-surface px-3" maxLength={400} placeholder="Where the public number can be checked" value={form.audienceEvidence} onChange={(e) => setForm({ ...form, audienceEvidence: e.target.value })} /></label>
          <label className="grid gap-1 text-[14px]">Choose your referral code<input className="h-11 rounded-md border border-line-strong bg-surface px-3 lowercase" required minLength={4} maxLength={24} pattern="[A-Za-z0-9]{4,24}" placeholder="yourname" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /><span className="text-[12px] text-ink-3">4–24 letters or numbers. This becomes your tracked Providia link if approved.</span></label>
          <Button type="submit">Send application</Button>
        </form>
      )}

      {creator && (
        <section className="grid gap-3 rounded-lg bg-surface p-5 shadow-1">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="text-[19px] font-[650]">{creator.name}</h2><p className="text-[14px] text-ink-3">{creator.platform ?? "Creator"}</p></div>
            <span className="rounded-full bg-surface-2 px-3 py-1 text-[13px] font-semibold capitalize">{creator.status}</span>
          </div>
          <p className="text-ink-2">{STATUS_TEXT[creator.status]}</p>
          {creator.status === "active" && <Button variant="secondary" onClick={() => void transition("paused")}>Pause creator partnership</Button>}
          {creator.status === "paused" && <Button onClick={() => void transition("active")}>Resume creator partnership</Button>}
        </section>
      )}

      {creator && (creator.status === "active" || creator.status === "paused") && referralUrl && (
        <section className="grid gap-4 rounded-lg bg-surface p-5 shadow-1">
          <div><h2 className="text-[19px] font-[650]">Your tracked link</h2><p className="mt-1 text-[14px] text-ink-3">Use this link for creator campaigns. Providia attributes only aggregate outcomes to your code.</p></div>
          <div className="flex flex-wrap items-center gap-2 rounded-md bg-surface-2 p-2"><code className="min-w-0 flex-1 truncate text-[13px]">{referralUrl}</code><Button size="sm" variant="secondary" onClick={() => copy(referralUrl)}>Copy</Button></div>
          <p className="text-[14px]">Commission rate: <strong>{creator.commissionBps / 100}%</strong>. A commission is created only from a verified, unrefunded payment.</p>
        </section>
      )}

      {dashboard && (
        <section className="grid gap-4 rounded-lg bg-surface p-5 shadow-1">
          <h2 className="text-[19px] font-[650]">Your results</h2>
          <div className="grid gap-3 sm:grid-cols-2"><p className="rounded-md bg-surface-2 p-3"><strong className="block text-[24px]">{dashboard.signups}</strong><span className="text-[13px] text-ink-3">Attributed signups</span></p><p className="rounded-md bg-surface-2 p-3"><strong className="block text-[24px]">{dashboard.paidReferrals}</strong><span className="text-[13px] text-ink-3">Confirmed paying referrals</span></p></div>
          <div>
            <h3 className="font-semibold">Commissions</h3>
            {Object.keys(dashboard.commissions).length ? (
              <ul className="mt-2 grid gap-2 text-[14px]">{Object.entries(dashboard.commissions).map(([currency, totals]) => <li key={currency} className="rounded-md bg-surface-2 p-3"><strong>{currency}</strong> · held {money(currency, totals.held)} · approved {money(currency, totals.approved)} · paid {money(currency, totals.paid)}</li>)}</ul>
            ) : <p className="mt-1 text-[14px] text-ink-3">No commission rows yet.</p>}
          </div>
          <p className="text-[12px] text-ink-3">This dashboard never shows who signed up, payment references, or other users’ account data.</p>
        </section>
      )}
    </div>
  );
}
