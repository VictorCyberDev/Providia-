"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { authHeader } from "@/lib/supabase/client";
import { inviteUrl } from "@/domain/partners/attribution";
import type { Dashboard } from "@/domain/partners/ambassador";

interface Overview {
  applied: boolean;
  status?: "applied" | "approved" | "active" | "paused" | "rejected";
  institution?: string;
  campaigns?: Array<{ slug: string; name: string; description: string }>;
  resources?: Array<{ slug: string; kind: string; title: string; version: number; body: string; assetUrl: string | null }>;
  links?: Array<{ code: string; channel: string; campaign: string }>;
  dashboard?: Dashboard | null;
}

const STATUS_TEXT: Record<NonNullable<Overview["status"]>, string> = {
  applied: "Your application is with the Providia team. A person reviews every application.",
  approved: "You are approved. Start whenever you are ready.",
  active: "You are an active ambassador.",
  paused: "Your ambassador status is paused. Contact us if you think that is a mistake.",
  rejected: "This application was not approved.",
};

const show = (c: { count: number | null; suppressed: boolean }) => (c.suppressed || c.count === null ? "fewer than 5" : String(c.count));

/** Ambassador home: apply, see approved resources, make tracked links, read your own aggregate results (counts under 5 are hidden). */
export function AmbassadorPanel() {
  const [state, setState] = useState<"loading" | "signed-out" | "offline" | "ready">("loading");
  const [data, setData] = useState<Overview | null>(null);
  const [msg, setMsg] = useState("");
  const [institution, setInstitution] = useState("");
  const [country, setCountry] = useState("");
  const [motivation, setMotivation] = useState("");
  const [origin, setOrigin] = useState("");

  const load = useCallback(async () => {
    const headers = await authHeader();
    if (!headers.Authorization) return setState("signed-out");
    const res = await fetch("/api/partners/ambassadors", { headers }).catch(() => null);
    if (!res || res.status === 503) return setState("offline");
    if (res.status === 401) return setState("signed-out");
    setData((await res.json()) as Overview);
    setState("ready");
  }, []);

  useEffect(() => {
    setOrigin(window.location.origin); // eslint-disable-line react-hooks/set-state-in-effect -- needs the browser origin
    void load();
  }, [load]);

  const send = async (url: string, method: string, body: unknown, ok: string) => {
    setMsg("");
    const headers = { ...(await authHeader()), "Content-Type": "application/json" };
    const res = await fetch(url, { method, headers, body: JSON.stringify(body) }).catch(() => null);
    const j = res ? ((await res.json().catch(() => ({}))) as { error?: string }) : {};
    setMsg(res?.ok ? ok : `That did not work (${j.error ?? "network"}).`);
    if (res?.ok) await load();
  };

  const copy = (text: string) => void navigator.clipboard?.writeText(text).then(() => setMsg("Copied."), () => setMsg("Could not copy in this browser."));

  if (state === "loading") return <p className="text-ink-3">Loading…</p>;
  if (state === "offline") return <p className="text-ink-3">Ambassador tools need Providia accounts, which are not available right now.</p>;
  if (state === "signed-out")
    return (
      <p className="text-ink-2">
        <Link className="font-semibold text-accent-soft-ink underline" href="/login?next=/partners/ambassador">
          Sign in
        </Link>{" "}
        to apply or to see your ambassador page.
      </p>
    );
  const d = data!;
  const s = d.status;

  return (
    <div className="flex flex-col gap-6">
      <p role="status" aria-live="polite" className="min-h-5 text-[14px] text-ink-2">
        {msg}
      </p>

      {!d.applied && (
        <form
          className="flex flex-col gap-3 rounded-lg bg-surface p-5 shadow-1"
          onSubmit={(e) => {
            e.preventDefault();
            void send("/api/partners/ambassadors", "POST", { institution, country: country || undefined, motivation: motivation || undefined }, "Application sent.");
          }}
        >
          <h2 className="text-[19px] font-[650]">Apply</h2>
          <label className="flex flex-col gap-1 text-[14px]">
            Your university or campus
            <input className="h-11 rounded-md border border-line-strong bg-surface px-3" value={institution} onChange={(e) => setInstitution(e.target.value)} required minLength={2} maxLength={160} />
          </label>
          <label className="flex flex-col gap-1 text-[14px]">
            Country code (optional, for example NG)
            <input className="h-11 w-24 rounded-md border border-line-strong bg-surface px-3 uppercase" value={country} onChange={(e) => setCountry(e.target.value)} maxLength={2} pattern="[A-Za-z]{2}" />
          </label>
          <label className="flex flex-col gap-1 text-[14px]">
            Why you want to do this (optional)
            <textarea className="min-h-24 rounded-md border border-line-strong bg-surface p-3" value={motivation} onChange={(e) => setMotivation(e.target.value)} maxLength={800} />
          </label>
          <p className="text-[13px] text-ink-3">Only the Providia team sees this. You will see only aggregate results for your own links, never who joined.</p>
          <Button type="submit">Send application</Button>
        </form>
      )}

      {d.applied && s && (
        <section className="flex flex-col gap-3 rounded-lg bg-surface p-5 shadow-1" aria-labelledby="st">
          <h2 id="st" className="text-[19px] font-[650]">
            {d.institution}
          </h2>
          <p className="text-ink-2">{STATUS_TEXT[s]}</p>
          {s === "approved" && <Button onClick={() => void send("/api/partners/ambassadors", "PATCH", { status: "active" }, "You are active.")}>Start as ambassador</Button>}
          {s === "active" && (
            <Button variant="secondary" onClick={() => void send("/api/partners/ambassadors", "PATCH", { status: "paused" }, "Paused.")}>
              Pause
            </Button>
          )}
        </section>
      )}

      {s === "active" && (
        <>
          <section className="flex flex-col gap-3 rounded-lg bg-surface p-5 shadow-1" aria-labelledby="camp">
            <h2 id="camp" className="text-[19px] font-[650]">
              Campaigns
            </h2>
            {d.campaigns?.length ? (
              <ul className="flex flex-col gap-3">
                {d.campaigns.map((c) => (
                  <li key={c.slug} className="flex flex-col gap-1">
                    <span className="font-semibold">{c.name}</span>
                    <span className="text-[14px] text-ink-3">{c.description}</span>
                    <Button size="sm" variant="secondary" onClick={() => void send("/api/partners/ambassadors/links", "POST", { campaign: c.slug }, "Link ready below.")}>
                      Get my link for this campaign
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-3">There is no live campaign right now.</p>
            )}
            {d.links?.length ? (
              <ul className="mt-2 flex flex-col gap-2" aria-label="Your links">
                {d.links.map((l) => (
                  <li key={l.code} className="flex items-center justify-between gap-2 rounded-md bg-surface-2 py-1.5 pl-3 pr-1.5">
                    <span className="min-w-0 truncate font-mono text-[13px]">{inviteUrl(origin || "https://providia.app", l.code)}</span>
                    <Button size="sm" variant="secondary" onClick={() => copy(inviteUrl(origin || "https://providia.app", l.code))}>
                      Copy
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          <section className="flex flex-col gap-3 rounded-lg bg-surface p-5 shadow-1" aria-labelledby="res">
            <h2 id="res" className="text-[19px] font-[650]">
              Approved messages and assets
            </h2>
            {d.resources?.length ? (
              <ul className="flex flex-col gap-4">
                {d.resources.map((r) => (
                  <li key={r.slug} className="flex flex-col gap-1">
                    <span className="font-semibold">
                      {r.title} <span className="text-[12px] font-normal text-ink-3">version {r.version}</span>
                    </span>
                    <p className="whitespace-pre-wrap text-[14px] text-ink-2">{r.body}</p>
                    <div className="flex gap-2">
                      <Button size="sm" variant="secondary" onClick={() => copy(r.body)}>
                        Copy text
                      </Button>
                      {r.assetUrl && (
                        <Button size="sm" variant="secondary" href={r.assetUrl}>
                          Open asset
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-3">No approved resources yet. Use only text published here: it has been checked.</p>
            )}
          </section>
        </>
      )}

      {d.dashboard && (
        <section className="flex flex-col gap-3 rounded-lg bg-surface p-5 shadow-1" aria-labelledby="dash">
          <h2 id="dash" className="text-[19px] font-[650]">
            Your results
          </h2>
          <p className="text-[14px] text-ink-2">
            {d.dashboard.visits} link visits. Joined: {show(d.dashboard.totals.signups)}. Active (used Providia after joining): {show(d.dashboard.totals.activated)}. Outcomes: {show(d.dashboard.totals.outcomes)}.
          </p>
          {d.dashboard.breakdown.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[14px]">
                <caption className="sr-only">Results by channel and campaign</caption>
                <thead>
                  <tr className="text-ink-3">
                    <th scope="col" className="py-1 pr-3 font-semibold">Channel</th>
                    <th scope="col" className="py-1 pr-3 font-semibold">Campaign</th>
                    <th scope="col" className="py-1 pr-3 font-semibold">Joined</th>
                    <th scope="col" className="py-1 pr-3 font-semibold">Active</th>
                  </tr>
                </thead>
                <tbody>
                  {d.dashboard.breakdown.map((r) => (
                    <tr key={`${r.channel}/${r.campaign}`} className="border-t border-line">
                      <td className="py-1 pr-3">{r.channel}</td>
                      <td className="py-1 pr-3">{r.campaign || "none"}</td>
                      <td className="py-1 pr-3">{show(r.signups)}</td>
                      <td className="py-1 pr-3">{show(r.activated)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-[13px] text-ink-3">{d.dashboard.note}</p>
        </section>
      )}
    </div>
  );
}
