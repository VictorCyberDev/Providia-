"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { authHeader } from "@/lib/supabase/client";
import { inviteUrl } from "@/domain/partners/attribution";
import type { Dashboard } from "@/domain/partners/ambassador";
import { InfoRequestCard } from "@/components/partners/InfoRequestCard";

interface Overview {
  applied: boolean;
  status?: "applied" | "approved" | "active" | "paused" | "rejected";
  institution?: string;
  identity?: { name: string; email: string };
  campaigns?: Array<{ slug: string; name: string; description: string }>;
  resources?: Array<{ slug: string; kind: string; title: string; version: number; body: string; assetUrl: string | null }>;
  links?: Array<{ code: string; channel: string; campaign: string }>;
  dashboard?: Dashboard | null;
}

const STATUS_TEXT: Record<NonNullable<Overview["status"]>, string> = {
  applied: "Application received. The Providia team reviews fit, reach and your activation plan before making a decision.",
  approved: "You are approved. Check your application email for your approval message, then activate your ambassador workspace when you are ready to begin.",
  active: "You are an active Providia ambassador. Your approved campaigns, assets and attribution are below.",
  paused: "Your ambassador activity is paused. Your historical attribution remains available.",
  rejected: "This application was not approved for the current ambassador cohort.",
};

const ROLES = ["Student", "Student leader", "Alumni", "Educator", "Community lead", "Other"];
const CHANNELS = ["Campus/community", "WhatsApp", "Instagram", "TikTok", "LinkedIn", "X / Twitter", "Email/newsletter", "Other"];
const show = (c: { count: number | null; suppressed: boolean }) => (c.suppressed || c.count === null ? "fewer than 5" : String(c.count));

function sourceSignals() {
  if (typeof window === "undefined") return {};
  const p = new URLSearchParams(window.location.search);
  const out: Record<string, string> = {};
  for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "ref"]) {
    const value = p.get(key)?.trim();
    if (value) out[key] = value.slice(0, 120);
  }
  return out;
}

/** Ambassador home: apply, get reviewed, then run campaigns and see aggregate attribution without exposing referred-user identities. */
export function AmbassadorPanel() {
  const [state, setState] = useState<"loading" | "signed-out" | "offline" | "ready">("loading");
  const [data, setData] = useState<Overview | null>(null);
  const [msg, setMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [institution, setInstitution] = useState("");
  const [country, setCountry] = useState("");
  const [role, setRole] = useState("");
  const [program, setProgram] = useState("");
  const [profileUrl, setProfileUrl] = useState("");
  const [primaryChannel, setPrimaryChannel] = useState("");
  const [audienceSize, setAudienceSize] = useState("");
  const [experience, setExperience] = useState("");
  const [motivation, setMotivation] = useState("");
  const [first30Days, setFirst30Days] = useState("");
  const [heardAbout, setHeardAbout] = useState("");
  const [origin, setOrigin] = useState("");

  const resetApplicationForm = () => {
    setInstitution("");
    setCountry("");
    setRole("");
    setProgram("");
    setProfileUrl("");
    setPrimaryChannel("");
    setAudienceSize("");
    setExperience("");
    setMotivation("");
    setFirst30Days("");
    setHeardAbout("");
  };

  const load = useCallback(async () => {
    const headers = await authHeader();
    if (!headers.Authorization) return setState("signed-out");
    const res = await fetch("/api/partners/ambassadors", { headers }).catch(() => null);
    if (!res || res.status === 503) return setState("offline");
    if (res.status === 401) return setState("signed-out");
    const body = (await res.json()) as Overview;
    setData(body);
    setName((current) => current || body.identity?.name || "");
    setEmail((current) => current || body.identity?.email || "");
    setState("ready");
  }, []);

  useEffect(() => {
    setOrigin(window.location.origin); // eslint-disable-line react-hooks/set-state-in-effect -- browser origin is needed for share links
    void load();
  }, [load]);

  const send = async (url: string, method: string, body: unknown, ok: string) => {
    setMsg("");
    const headers = { ...(await authHeader()), "Content-Type": "application/json" };
    const res = await fetch(url, { method, headers, body: JSON.stringify(body) }).catch(() => null);
    const j = res ? ((await res.json().catch(() => ({}))) as { error?: string; issues?: Array<{ path: string; message: string }> }) : {};
    const detail = j.issues?.[0]?.message;
    setMsg(res?.ok ? ok : `That did not work${detail ? `: ${detail}` : ` (${j.error ?? "network"})`}.`);
    if (res?.ok) await load();
    return Boolean(res?.ok);
  };

  const copy = (text: string) => void navigator.clipboard?.writeText(text).then(() => setMsg("Copied."), () => setMsg("Could not copy in this browser."));

  if (state === "loading") return <p className="text-ink-3">Loading ambassador program…</p>;
  if (state === "offline") return <p className="text-ink-3">The ambassador workspace is temporarily unavailable.</p>;
  if (state === "signed-out")
    return (
      <div className="rounded-2xl border border-line bg-surface p-6 shadow-1">
        <p className="text-[13px] font-semibold uppercase tracking-[0.16em] text-accent-soft-ink">Providia Ambassador Network</p>
        <h2 className="mt-2 text-[26px] font-[700] tracking-tight">Represent opportunity where you already have influence.</h2>
        <p className="mt-3 max-w-2xl text-ink-2">Ambassadors help students and early-career people discover verified opportunities, learn how to qualify and move from discovery to action. Applications are reviewed by a person; this is not an automatic referral signup.</p>
        <Link className="mt-5 inline-flex font-semibold text-accent-soft-ink underline" href="/login?next=/partners/ambassador">
          Sign in to apply
        </Link>
      </div>
    );

  const d = data!;
  const s = d.status;

  return (
    <div className="flex flex-col gap-6">
      <section className="overflow-hidden rounded-2xl border border-line bg-surface p-6 shadow-1 md:p-8">
        <p className="text-[13px] font-semibold uppercase tracking-[0.16em] text-accent-soft-ink">Providia Ambassador Network</p>
        <div className="mt-3 grid gap-6 lg:grid-cols-[1.3fr_.7fr] lg:items-end">
          <div>
            <h1 className="max-w-3xl text-[30px] font-[720] leading-tight tracking-[-0.025em] md:text-[40px]">Build access, not noise.</h1>
            <p className="mt-3 max-w-2xl text-[16px] leading-7 text-ink-2">Bring credible scholarships, programs and career opportunities into the communities that trust you. Providia gives approved ambassadors tracked campaigns, reviewed messaging and a private performance dashboard.</p>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[["01", "Apply"], ["02", "Review"], ["03", "Activate"]].map(([n, label]) => (
              <div key={n} className="rounded-xl bg-surface-2 p-3">
                <div className="text-[12px] font-semibold text-ink-3">{n}</div>
                <div className="mt-1 text-[14px] font-semibold">{label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <p role="status" aria-live="polite" className="min-h-5 text-[14px] text-ink-2">{msg}</p>

      {!d.applied && (
        <form
          className="flex flex-col gap-6 rounded-2xl border border-line bg-surface p-5 shadow-1 md:p-7"
          onSubmit={async (e) => {
            e.preventDefault();
            setSubmitting(true);
            const submitted = await send(
              "/api/partners/ambassadors",
              "POST",
              {
                name,
                email,
                institution,
                country: country || undefined,
                role,
                program: program || undefined,
                profileUrl: profileUrl || undefined,
                primaryChannel,
                audienceSize: audienceSize || undefined,
                experience,
                motivation,
                first30Days,
                heardAbout: heardAbout || undefined,
                source: sourceSignals(),
              },
              "Application sent. If approved, we will email the verified address shown on this application.",
            );
            if (submitted) resetApplicationForm();
            setSubmitting(false);
          }}
        >
          <div>
            <h2 className="text-[22px] font-[680]">Your application</h2>
            <p className="mt-1 text-[14px] text-ink-3">Your name and verified Providia email are required. Approval and onboarding messages will be sent to this email. Country/region is optional.</p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-[14px] font-medium">Full name
              <input className="h-11 rounded-md border border-line-strong bg-surface px-3 font-normal" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={160} autoComplete="name" placeholder="Your full name" />
            </label>
            <label className="flex flex-col gap-1.5 text-[14px] font-medium">Email for approval and onboarding
              <input type="email" className="h-11 rounded-md border border-line-strong bg-surface-2 px-3 font-normal text-ink-2" value={email} readOnly required maxLength={320} autoComplete="email" aria-describedby="ambassador-email-note" />
              <span id="ambassador-email-note" className="text-[11px] font-normal leading-4 text-ink-3">This is your verified Providia account email. We lock it so approval cannot be sent to an unverified address.</span>
            </label>
            <label className="flex flex-col gap-1.5 text-[14px] font-medium">University, school or community
              <input className="h-11 rounded-md border border-line-strong bg-surface px-3 font-normal" value={institution} onChange={(e) => setInstitution(e.target.value)} required minLength={2} maxLength={160} placeholder="e.g. FUTO, ALX community, Women in Tech Lagos" />
            </label>
            <label className="flex flex-col gap-1.5 text-[14px] font-medium">Your role
              <select className="h-11 rounded-md border border-line-strong bg-surface px-3 font-normal" value={role} onChange={(e) => setRole(e.target.value)} required>
                <option value="">Choose one</option>{ROLES.map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-[14px] font-medium">Program / field <span className="font-normal text-ink-3">(optional)</span>
              <input className="h-11 rounded-md border border-line-strong bg-surface px-3 font-normal" value={program} onChange={(e) => setProgram(e.target.value)} maxLength={160} placeholder="e.g. Biotechnology, Computer Science" />
            </label>
            <label className="flex flex-col gap-1.5 text-[14px] font-medium">Country or region <span className="font-normal text-ink-3">(optional)</span>
              <input className="h-11 rounded-md border border-line-strong bg-surface px-3 font-normal" value={country} onChange={(e) => setCountry(e.target.value)} maxLength={80} placeholder="e.g. Nigeria, West Africa" />
            </label>
            <label className="flex flex-col gap-1.5 text-[14px] font-medium">Public profile <span className="font-normal text-ink-3">(optional)</span>
              <input type="url" className="h-11 rounded-md border border-line-strong bg-surface px-3 font-normal" value={profileUrl} onChange={(e) => setProfileUrl(e.target.value)} maxLength={500} placeholder="LinkedIn, X, Instagram or community profile URL" />
            </label>
            <label className="flex flex-col gap-1.5 text-[14px] font-medium">Primary channel
              <select className="h-11 rounded-md border border-line-strong bg-surface px-3 font-normal" value={primaryChannel} onChange={(e) => setPrimaryChannel(e.target.value)} required>
                <option value="">Choose where you reach people</option>{CHANNELS.map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-[14px] font-medium">Approximate audience/community size <span className="font-normal text-ink-3">(optional)</span>
              <input className="h-11 rounded-md border border-line-strong bg-surface px-3 font-normal" value={audienceSize} onChange={(e) => setAudienceSize(e.target.value)} maxLength={80} placeholder="e.g. 500 WhatsApp members, 2k followers" />
            </label>
            <label className="flex flex-col gap-1.5 text-[14px] font-medium">How did you hear about this? <span className="font-normal text-ink-3">(optional)</span>
              <input className="h-11 rounded-md border border-line-strong bg-surface px-3 font-normal" value={heardAbout} onChange={(e) => setHeardAbout(e.target.value)} maxLength={120} placeholder="Email, campus lead, friend, social post…" />
            </label>
          </div>

          <label className="flex flex-col gap-1.5 text-[14px] font-medium">Tell us about a community, leadership or outreach experience
            <textarea className="min-h-28 rounded-md border border-line-strong bg-surface p-3 font-normal" value={experience} onChange={(e) => setExperience(e.target.value)} required minLength={20} maxLength={1200} placeholder="What did you lead, grow, organize or communicate? What happened?" />
          </label>
          <label className="flex flex-col gap-1.5 text-[14px] font-medium">Why Providia, and why should your community trust you with it?
            <textarea className="min-h-28 rounded-md border border-line-strong bg-surface p-3 font-normal" value={motivation} onChange={(e) => setMotivation(e.target.value)} required minLength={20} maxLength={800} placeholder="Be specific. We value fit and credibility more than follower count." />
          </label>
          <label className="flex flex-col gap-1.5 text-[14px] font-medium">What would you do in your first 30 days?
            <textarea className="min-h-28 rounded-md border border-line-strong bg-surface p-3 font-normal" value={first30Days} onChange={(e) => setFirst30Days(e.target.value)} required minLength={20} maxLength={1200} placeholder="Describe the channels, communities or activities you would use and what success would look like." />
          </label>

          <div className="rounded-xl bg-surface-2 p-4 text-[13px] leading-6 text-ink-2">
            <strong className="text-ink">What happens next:</strong> a person reviews the application. If approved, Providia automatically emails the verified address above with your acceptance and ambassador workspace. Your first mission is already waiting when you arrive.
          </div>
          <Button type="submit" disabled={submitting || !name.trim() || !email}>{submitting ? "Sending application…" : "Submit ambassador application"}</Button>
        </form>
      )}

      {d.applied && s && (
        <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-6 shadow-1" aria-labelledby="st">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-ink-3">Application status</p><h2 id="st" className="mt-1 text-[21px] font-[680]">{d.institution}</h2></div>
            <span className="rounded-full bg-surface-2 px-3 py-1 text-[13px] font-semibold capitalize">{s}</span>
          </div>
          <p className="text-ink-2">{STATUS_TEXT[s]}</p>
          {s === "approved" && <Button onClick={() => void send("/api/partners/ambassadors", "PATCH", { status: "active" }, "Your ambassador workspace is active.")}>Activate ambassador workspace</Button>}
          {s === "active" && <Button variant="secondary" onClick={() => void send("/api/partners/ambassadors", "PATCH", { status: "paused" }, "Ambassador activity paused.")}>Pause activity</Button>}
        </section>
      )}
      {d.applied && s === "applied" && <InfoRequestCard />}

      {s === "active" && (
        <>
          <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-6 shadow-1" aria-labelledby="camp">
            <h2 id="camp" className="text-[19px] font-[650]">Campaigns</h2>
            {d.campaigns?.length ? <ul className="flex flex-col gap-3">{d.campaigns.map((c) => <li key={c.slug} className="flex flex-col gap-1 rounded-xl bg-surface-2 p-4"><span className="font-semibold">{c.name}</span><span className="text-[14px] text-ink-3">{c.description}</span><Button size="sm" variant="secondary" onClick={() => void send("/api/partners/ambassadors/links", "POST", { campaign: c.slug }, "Tracked link ready below.")}>Create tracked campaign link</Button></li>)}</ul> : <p className="text-ink-3">There is no live campaign right now.</p>}
            {d.links?.length ? <ul className="mt-2 flex flex-col gap-2" aria-label="Your links">{d.links.map((l) => <li key={l.code} className="flex items-center justify-between gap-2 rounded-md bg-surface-2 py-1.5 pl-3 pr-1.5"><span className="min-w-0 truncate font-mono text-[13px]">{inviteUrl(origin || "https://providia.app", l.code)}</span><Button size="sm" variant="secondary" onClick={() => copy(inviteUrl(origin || "https://providia.app", l.code))}>Copy</Button></li>)}</ul> : null}
          </section>

          <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-6 shadow-1" aria-labelledby="res">
            <h2 id="res" className="text-[19px] font-[650]">Approved messages and assets</h2>
            {d.resources?.length ? <ul className="flex flex-col gap-4">{d.resources.map((r) => <li key={r.slug} className="flex flex-col gap-1"><span className="font-semibold">{r.title} <span className="text-[12px] font-normal text-ink-3">version {r.version}</span></span><p className="whitespace-pre-wrap text-[14px] text-ink-2">{r.body}</p><div className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => copy(r.body)}>Copy text</Button>{r.assetUrl && <Button size="sm" variant="secondary" href={r.assetUrl}>Open asset</Button>}</div></li>)}</ul> : <p className="text-ink-3">No approved resources yet. Use only material published here once it appears.</p>}
          </section>
        </>
      )}

      {d.dashboard && (
        <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-6 shadow-1" aria-labelledby="dash">
          <h2 id="dash" className="text-[19px] font-[650]">Your results</h2>
          <div className="grid gap-2 sm:grid-cols-4">
            <div className="rounded-xl bg-surface-2 p-4"><div className="text-[12px] text-ink-3">Link visits</div><div className="mt-1 text-[22px] font-semibold">{d.dashboard.visits}</div></div>
            <div className="rounded-xl bg-surface-2 p-4"><div className="text-[12px] text-ink-3">Joined</div><div className="mt-1 text-[22px] font-semibold">{show(d.dashboard.totals.signups)}</div></div>
            <div className="rounded-xl bg-surface-2 p-4"><div className="text-[12px] text-ink-3">Activated</div><div className="mt-1 text-[22px] font-semibold">{show(d.dashboard.totals.activated)}</div></div>
            <div className="rounded-xl bg-surface-2 p-4"><div className="text-[12px] text-ink-3">Outcomes</div><div className="mt-1 text-[22px] font-semibold">{show(d.dashboard.totals.outcomes)}</div></div>
          </div>
          {d.dashboard.breakdown.length > 0 && <div className="overflow-x-auto"><table className="w-full text-left text-[14px]"><caption className="sr-only">Results by channel and campaign</caption><thead><tr className="text-ink-3"><th scope="col" className="py-1 pr-3 font-semibold">Channel</th><th scope="col" className="py-1 pr-3 font-semibold">Campaign</th><th scope="col" className="py-1 pr-3 font-semibold">Joined</th><th scope="col" className="py-1 pr-3 font-semibold">Active</th></tr></thead><tbody>{d.dashboard.breakdown.map((r) => <tr key={`${r.channel}/${r.campaign}`} className="border-t border-line"><td className="py-1 pr-3">{r.channel}</td><td className="py-1 pr-3">{r.campaign || "none"}</td><td className="py-1 pr-3">{show(r.signups)}</td><td className="py-1 pr-3">{show(r.activated)}</td></tr>)}</tbody></table></div>}
          <p className="text-[13px] text-ink-3">{d.dashboard.note}</p>
        </section>
      )}
    </div>
  );
}
