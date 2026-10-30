"use client";
import { useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { countryName } from "@/data";
import { authHeader } from "@/lib/supabase/client";
import { useAdmin } from "@/lib/adminApi";
import { LoadState, PageHead, Table, when } from "./parts";
import { Panel } from "./Panel";

async function send(url: string, body: unknown): Promise<{ ok: boolean; json: Record<string, unknown> | null }> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeader()) }, body: JSON.stringify(body) }).catch(() => null);
  return { ok: Boolean(res?.ok), json: (await res?.json().catch(() => null)) as Record<string, unknown> | null };
}
const say = (ok: boolean, msg: string, why?: unknown) => toast(ok ? msg : `Didn’t work${why ? `: ${String(why).replace(/[-_]/g, " ")}` : ""}.`, ok ? undefined : { tone: "error" });
const pct = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 100)}%` : "–");

/* ---------------------------------------------------------------- Plus surfaces */
export function PlusSurfacesAdmin() {
  const { data, state } = useAdmin<{ surfaces: Array<{ surface: string; impressions: number; clicks: number; checkoutStarted: number; checkoutCompleted: number; paid: number }> }>("/api/admin/plus-surfaces");
  return (
    <div className="flex flex-col gap-6">
      <PageHead title="Plus surfaces" sub="Which upgrade prompt leads to payments, last 30 days. Judged by verified payments, not clicks." />
      <LoadState state={state} />
      {data && <Table title="By surface" rowKey={(s) => s.surface} rows={data.surfaces} empty="No upgrade events yet. Prompts appear on Home (several matches) and Career (gaps)." cols={[{ label: "Surface", cell: (s) => s.surface }, { label: "Impressions", cell: (s) => s.impressions }, { label: "Clicks", cell: (s) => `${s.clicks} (${pct(s.clicks, s.impressions)})` }, { label: "Checkout started", cell: (s) => s.checkoutStarted }, { label: "Verified payments", cell: (s) => s.paid }]} />}
    </div>
  );
}

/* ---------------------------------------------------------------- Sponsored */
export function SponsorAdmin() {
  const { data, state, reload } = useAdmin<{ orgs: Array<{ id: string; name: string; country: string | null }>; deals: Array<{ id: string; org_id: string; seats: number; assigned: number; active: number; expires_at: string; status: string }> }>("/api/admin/sponsor");
  const [name, setName] = useState("");
  const [org, setOrg] = useState("");
  const [seats, setSeats] = useState("10");
  const [expires, setExpires] = useState("");
  const [deal, setDeal] = useState("");
  const [email, setEmail] = useState("");
  return (
    <div className="flex flex-col gap-6">
      <PageHead title="Sponsored seats" sub="An organisation pays for seats; each person gets Plus access marked “sponsored” and is NOT counted as personally paid." />
      <LoadState state={state} />
      {data && (
        <>
          <Table title="Deals" rowKey={(d) => d.id} rows={data.deals} empty="No deals yet." cols={[{ label: "Organisation", cell: (d) => data.orgs.find((o) => o.id === d.org_id)?.name ?? "?" }, { label: "Seats", cell: (d) => `${d.assigned}/${d.seats} assigned, ${d.active} active` }, { label: "Expires", cell: (d) => when(d.expires_at) }, { label: "Status", cell: (d) => d.status }, { label: "Deal id", cell: (d) => <code className="text-[12px]">{d.id}</code> }]} />
          <div className="grid gap-6 lg:grid-cols-3">
            <Panel title="Add organisation">
              <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} />
              <Button className="mt-3" size="sm" disabled={!name.trim()} onClick={async () => { const r = await send("/api/admin/sponsor", { op: "org", name }); say(r.ok, "Organisation added.", r.json?.reason); setName(""); reload(); }}>Add</Button>
            </Panel>
            <Panel title="Add deal">
              <label className="block text-[14px] font-medium">Organisation<select className="mt-1 w-full rounded-md border border-line bg-surface p-2" value={org} onChange={(e) => setOrg(e.target.value)}><option value="">Choose…</option>{data.orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
              <TextField label="Seats" value={seats} onChange={(e) => setSeats(e.target.value)} />
              <TextField label="Expires (YYYY-MM-DD)" value={expires} onChange={(e) => setExpires(e.target.value)} />
              <Button className="mt-3" size="sm" disabled={!org || !expires} onClick={async () => { const r = await send("/api/admin/sponsor", { op: "deal", orgId: org, seats: Number(seats), expiresAt: expires }); say(r.ok, "Deal created.", r.json?.reason); reload(); }}>Create</Button>
            </Panel>
            <Panel title="Assign a seat">
              <label className="block text-[14px] font-medium">Deal<select className="mt-1 w-full rounded-md border border-line bg-surface p-2" value={deal} onChange={(e) => setDeal(e.target.value)}><option value="">Choose…</option>{data.deals.filter((d) => d.status === "active").map((d) => <option key={d.id} value={d.id}>{data.orgs.find((o) => o.id === d.org_id)?.name} ({d.assigned}/{d.seats})</option>)}</select></label>
              <TextField label="Account email" value={email} onChange={(e) => setEmail(e.target.value)} />
              <Button className="mt-3" size="sm" disabled={!deal || !email} onClick={async () => { const r = await send("/api/admin/sponsor", { op: "assign", dealId: deal, email }); say(r.ok, "Seat assigned: Plus (sponsored).", r.json?.reason); setEmail(""); reload(); }}>Assign</Button>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Commissions */
export function CommissionsAdmin() {
  const { data, state, reload } = useAdmin<{ rows: Array<{ id: number; partner_kind: string; partner_id: string; payment_reference: string; amount_minor: number; currency: string; rate_bps: number; state: string; created_at: string }>; totals: Record<string, number> }>("/api/admin/commissions");
  return (
    <div className="flex flex-col gap-6">
      <PageHead title="Commissions" sub="Created only from verified, unrefunded payments. A refund reverses the row; commission already paid is flagged for clawback." />
      <LoadState state={state} />
      {data && (
        <>
          <Panel title="Totals (not reversed)"><p className="text-[14px]">{Object.keys(data.totals).length ? Object.entries(data.totals).map(([k, v]) => `${k.replace(":", " ")} ${(v / 100).toLocaleString("en-GB")}`).join(" · ") : "None yet."}</p></Panel>
          <Table title="Ledger" rowKey={(r) => String(r.id)} rows={data.rows} empty="No commissions. They appear when a creator-referred buyer pays and the creator has a rate." cols={[{ label: "Partner", cell: (r) => `${r.partner_kind} ${r.partner_id.slice(0, 8)}` }, { label: "Payment", cell: (r) => <code className="text-[12px]">{r.payment_reference}</code> }, { label: "Amount", cell: (r) => `${r.currency} ${(r.amount_minor / 100).toLocaleString("en-GB")} (${r.rate_bps / 100}%)` }, { label: "State", cell: (r) => <Badge>{r.state}</Badge> }, { label: "", cell: (r) => (r.state === "held" ? <Button size="sm" variant="secondary" onClick={async () => { const x = await send("/api/admin/commissions", { id: r.id, to: "approved" }); say(x.ok, "Approved.", x.json?.reason); reload(); }}>Approve</Button> : r.state === "approved" ? <Button size="sm" variant="secondary" onClick={async () => { const x = await send("/api/admin/commissions", { id: r.id, to: "paid" }); say(x.ok, "Marked paid.", x.json?.reason); reload(); }}>Mark paid</Button> : null) }]} />
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Viral */
export function ViralAdmin() {
  const { data, state } = useAdmin<{ byKind: Array<{ kind: string; generated: number; shares: number; views: number; ctaClicks: number; signups: number; activated: number; paid: number }> }>("/api/admin/viral");
  return (
    <div className="flex flex-col gap-6">
      <PageHead title="Viral assets" sub="Shareable objects people create, and what they bring back: views, clicks, signups, activation and payment." />
      <LoadState state={state} />
      {data && <Table title="By asset type" rowKey={(r) => r.kind} rows={data.byKind} cols={[{ label: "Asset", cell: (r) => r.kind.replace(/_/g, " ") }, { label: "Generated", cell: (r) => r.generated }, { label: "Shares", cell: (r) => r.shares }, { label: "Views", cell: (r) => r.views }, { label: "CTA clicks", cell: (r) => r.ctaClicks }, { label: "Signups", cell: (r) => r.signups }, { label: "Activated", cell: (r) => r.activated }, { label: "Paid", cell: (r) => r.paid }]} />}
    </div>
  );
}

/* ---------------------------------------------------------------- Lifecycle */
export function LifecycleAdmin() {
  const { data, state } = useAdmin<{ total: number; optOuts: number; segments: Array<{ segment: string; n: number; sample: string[] }>; note: string }>("/api/admin/lifecycle");
  return (
    <div className="flex flex-col gap-6">
      <PageHead title="Lifecycle" sub="Who belongs in which return-and-conversion segment. Nothing is sent from this page." />
      <LoadState state={state} />
      {data && (
        <>
          <Panel title="Summary"><p className="text-[14px]">{data.total} accounts · {data.optOuts} email opt-outs recorded. {data.note}</p></Panel>
          <Table title="Segments" rowKey={(s) => s.segment} rows={data.segments} cols={[{ label: "Segment", cell: (s) => s.segment.replace(/_/g, " ").toLowerCase() }, { label: "People", cell: (s) => s.n }, { label: "Examples", cell: (s) => s.sample.slice(0, 5).map((id, i) => <Link key={id} className="mr-2 underline" href={`/admin/users/${id}`}>{i + 1}</Link>) }]} />
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Campuses */
export function CampusesAdmin() {
  const { data, state } = useAdmin<{ campuses: Array<{ institution: string; country: string; users: number; new7: number; activated: number; recommendation: string }>; note: string }>("/api/admin/campuses");
  return (
    <div className="flex flex-col gap-6">
      <PageHead title="Campuses" sub={data?.note ?? "Institutions people typed into their profile."} />
      <LoadState state={state} />
      {data && <Table title="Campus nodes" rowKey={(c) => c.institution} rows={data.campuses} empty="No institutions recorded in profiles yet." cols={[{ label: "Institution", cell: (c) => c.institution }, { label: "Country", cell: (c) => (c.country ? countryName(c.country) : "Unknown") }, { label: "Users", cell: (c) => c.users }, { label: "New 7d", cell: (c) => c.new7 }, { label: "Activated", cell: (c) => `${c.activated} (${pct(c.activated, c.users)})` }, { label: "Recommendation", cell: (c) => c.recommendation }]} />}
    </div>
  );
}

/* ---------------------------------------------------------------- Ambassadors */
export function AmbassadorsAdmin() {
  const { data, state, reload } = useAdmin<{ ambassadors: Array<{ id: string; status: string; institution: string; country: string | null; appliedAt: string }> }>("/api/partners/admin/ambassadors");
  const move = async (id: string, to: string) => { const r = await send("/api/partners/admin/ambassadors", { action: "transition", id, to }); say(r.ok, `Moved to ${to}.`, r.json?.error); reload(); };
  return (
    <div className="flex flex-col gap-6">
      <PageHead title="Ambassadors" sub="Applications and active ambassadors. “View as” shows exactly what they see, read-only." />
      <LoadState state={state} />
      {data && <Table title="Ambassadors" rowKey={(a) => a.id} rows={data.ambassadors ?? []} empty="No ambassador applications yet. People can apply at /ambassadors." cols={[{ label: "Institution", cell: (a) => a.institution }, { label: "Country", cell: (a) => (a.country ? countryName(a.country) : "Unknown") }, { label: "Status", cell: (a) => <Badge>{a.status}</Badge> }, { label: "Applied", cell: (a) => when(a.appliedAt) }, { label: "", cell: (a) => (<span className="flex flex-wrap gap-2"><Link className="underline" href={`/admin/people/ambassadors/${a.id}`}>View as</Link>{a.status === "applied" && <Button size="sm" variant="secondary" onClick={() => void move(a.id, "active")}>Approve</Button>}{a.status === "applied" && <Button size="sm" variant="quiet" onClick={() => void move(a.id, "rejected")}>Reject</Button>}</span>) }]} />}
    </div>
  );
}

export function AmbassadorView({ id }: { id: string }) {
  const { data, state } = useAdmin<Record<string, unknown>>(`/api/admin/ambassadors/${id}`);
  return (
    <div className="flex flex-col gap-6">
      <Link href="/admin/people/ambassadors" className="text-[14px] text-ink-3 hover:text-ink">← Ambassadors</Link>
      <PageHead title="Viewing as this ambassador" sub="Read-only. This is the data the ambassador’s own dashboard receives. You are not signed in as them and nothing here can be changed." />
      <LoadState state={state} />
      {data && <Panel title="What they see"><pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap text-[12px]">{JSON.stringify(data, null, 2)}</pre></Panel>}
    </div>
  );
}

/* ---------------------------------------------------------------- Creators */
export function CreatorsAdmin() {
  const { data, state, reload } = useAdmin<{ creators: Array<{ id: string; name: string; platform: string | null; country: string | null; audience_size: number | null; status: string; code: string | null; commission_bps: number; signups: number; paidReferrals: number }> }>("/api/admin/creators");
  const [f, setF] = useState({ name: "", platform: "", profileUrl: "", country: "", audienceSize: "", audienceEvidence: "", code: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="flex flex-col gap-6">
      <PageHead title="Creators" sub="Independent of ambassadors. A creator earns only from verified payments, at the rate you set here." />
      <LoadState state={state} />
      {data && (
        <>
          <Table title="Creators" rowKey={(c) => c.id} rows={data.creators} empty="No creators yet." cols={[{ label: "Name", cell: (c) => c.name }, { label: "Platform", cell: (c) => c.platform ?? "–" }, { label: "Audience", cell: (c) => c.audience_size ?? "unverified" }, { label: "Link", cell: (c) => (c.code ? <code className="text-[12px]">/?ref={c.code}</code> : "–") }, { label: "Signups / paid", cell: (c) => `${c.signups} / ${c.paidReferrals}` }, { label: "Rate", cell: (c) => `${c.commission_bps / 100}%` }, { label: "Status", cell: (c) => (<select aria-label={`Status of ${c.name}`} className="rounded-md border border-line bg-surface p-1" value={c.status} onChange={async (e) => { const r = await send("/api/admin/creators", { op: "status", id: c.id, status: e.target.value }); say(r.ok, "Status updated."); reload(); }}>{["prospect", "invited", "active", "paused", "rejected"].map((s) => <option key={s}>{s}</option>)}</select>) }, { label: "Set rate %", cell: (c) => (<input aria-label={`Commission percent for ${c.name}`} className="w-16 rounded-md border border-line bg-surface p-1" defaultValue={c.commission_bps / 100} onBlur={async (e) => { const bps = Math.round(Number(e.target.value) * 100); if (bps !== c.commission_bps) { const r = await send("/api/admin/creators", { op: "rate", id: c.id, commissionBps: bps }); say(r.ok, "Rate saved.", r.json?.reason); reload(); } }} />) }]} />
          <Panel title="Add a creator" meta="Record only what is public. Do not guess contact details.">
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label="Name" value={f.name} onChange={set("name")} /><TextField label="Platform" value={f.platform} onChange={set("platform")} />
              <TextField label="Public profile URL" value={f.profileUrl} onChange={set("profileUrl")} /><TextField label="Country (ISO-2)" value={f.country} onChange={set("country")} />
              <TextField label="Audience size (if public)" value={f.audienceSize} onChange={set("audienceSize")} /><TextField label="Where the audience size comes from" value={f.audienceEvidence} onChange={set("audienceEvidence")} />
              <TextField label="Referral code (4-24 letters/numbers)" value={f.code} onChange={set("code")} />
            </div>
            <Button className="mt-3" size="sm" disabled={!f.name.trim()} onClick={async () => { const r = await send("/api/admin/creators", { op: "create", ...f }); say(r.ok, "Creator added.", r.json?.reason); if (r.ok) setF({ name: "", platform: "", profileUrl: "", country: "", audienceSize: "", audienceEvidence: "", code: "" }); reload(); }}>Add creator</Button>
          </Panel>
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Brief */
export function BriefPanel() {
  const { data, state } = useAdmin<{ asOf: string; growth: string[]; revenue: string[]; actionRequired: Array<{ text: string; href: string }>; markets: string[]; recommendations: Array<{ text: string; href: string }> }>("/api/admin/brief");
  if (state !== "ready" || !data) return null;
  const list = (title: string, items: Array<string | { text: string; href: string }>) => (
    <div>
      <h3 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">{title}</h3>
      <ul className="mt-1 flex flex-col gap-1 text-[14px]">{items.map((i, k) => (<li key={k}>{typeof i === "string" ? i : <Link className="underline underline-offset-2" href={i.href}>{i.text}</Link>}</li>))}{items.length === 0 && <li className="text-ink-3">Nothing.</li>}</ul>
    </div>
  );
  return (
    <Panel id="morning-brief" title="Morning brief" meta={`Compiled from production numbers at ${when(data.asOf)}. Zeros are real zeros.`}>
      <div className="grid gap-4 md:grid-cols-2">{list("Growth", data.growth)}{list("Revenue", data.revenue)}{list("Action required", data.actionRequired)}{list("Markets", data.markets)}{list("Recommendations", data.recommendations)}</div>
    </Panel>
  );
}

/* ---------------------------------------------------------------- Pricing */
export function PricingAdmin() {
  const { data, state, reload } = useAdmin<{ book: Array<{ id: string; market: string; currency: string; monthly_minor: number; provider: string; billing_mode: string; enabled: boolean; price_version: string; note: string | null }>; providerCurrencies: { paystack: string[] }; payments: Array<{ currency: string; market: string; priceVersion: string; payments: number; refunded: number; revenueMinor: number }>; funnel: Array<{ currency: string; priceViews: number; clicks: number; checkouts: number; paid: number }> }>("/api/admin/pricing");
  const [f, setF] = useState({ currency: "", market: "*", monthlyMinor: "", priceVersion: "", note: "" });
  const money = (minor: number, cur: string) => { try { const d = new Intl.NumberFormat("en", { style: "currency", currency: cur }).resolvedOptions().maximumFractionDigits ?? 2; return new Intl.NumberFormat("en", { style: "currency", currency: cur }).format(minor / 10 ** d); } catch { return `${cur} ${minor}`; } };
  return (
    <div className="flex flex-col gap-6">
      <PageHead title="Pricing" sub="One price book. A price is only quoted to buyers when it is enabled here AND the payment provider is configured to charge that currency. Prices are never edited in place: add a new version." />
      <LoadState state={state} />
      {data && (
        <>
          <Panel title="Provider currencies" meta="Set PAYSTACK_CURRENCIES in Vercel after enabling a currency in the Paystack dashboard."><p className="text-[14px]">Paystack: {data.providerCurrencies.paystack.join(", ")}</p></Panel>
          <Table title="Price book" rowKey={(r) => r.id} rows={data.book} cols={[{ label: "Currency", cell: (r) => r.currency }, { label: "Market", cell: (r) => (r.market === "*" ? "All" : r.market) }, { label: "Monthly", cell: (r) => money(r.monthly_minor, r.currency) }, { label: "Version", cell: (r) => r.price_version }, { label: "Mode", cell: (r) => r.billing_mode.replace(/_/g, " ") }, { label: "Provider can charge", cell: (r) => (data.providerCurrencies.paystack.includes(r.currency) ? "yes" : "no") }, { label: "Note", cell: (r) => <span className="text-[12px] text-ink-3">{r.note ?? ""}</span> }, { label: "", cell: (r) => (<Button size="sm" variant={r.enabled ? "secondary" : "primary"} onClick={async () => { const x = await send("/api/admin/pricing", { op: "set_enabled", id: r.id, enabled: !r.enabled }); say(x.ok, r.enabled ? "Disabled." : "Enabled.", x.json?.reason); reload(); }}>{r.enabled ? "Disable" : "Enable"}</Button>) }]} />
          <Table title="Verified payments by currency, market and price version" rowKey={(r) => `${r.currency}${r.market}${r.priceVersion}`} rows={data.payments} empty="No verified payments yet." cols={[{ label: "Currency", cell: (r) => r.currency }, { label: "Market", cell: (r) => r.market }, { label: "Version", cell: (r) => r.priceVersion }, { label: "Payments", cell: (r) => r.payments }, { label: "Refunded", cell: (r) => r.refunded }, { label: "Verified revenue", cell: (r) => money(r.revenueMinor, r.currency) }]} />
          <Table title="Funnel by currency" meta="Events since price tracking began." rowKey={(r) => r.currency} rows={data.funnel} empty="No price views yet." cols={[{ label: "Currency", cell: (r) => r.currency }, { label: "Price views", cell: (r) => r.priceViews }, { label: "Plus clicks", cell: (r) => r.clicks }, { label: "Checkouts started", cell: (r) => r.checkouts }, { label: "Verified payments", cell: (r) => r.paid }]} />
          <Panel title="Add a price version" meta="Created disabled. Amount is in the currency's minor unit (cents, kobo).">
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label="Currency (ISO 4217)" value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })} /><TextField label="Market (* or ISO-2 country)" value={f.market} onChange={(e) => setF({ ...f, market: e.target.value })} />
              <TextField label="Monthly amount (minor unit)" value={f.monthlyMinor} onChange={(e) => setF({ ...f, monthlyMinor: e.target.value })} /><TextField label="Version label (e.g. v2)" value={f.priceVersion} onChange={(e) => setF({ ...f, priceVersion: e.target.value })} />
              <TextField label="Note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
            </div>
            <Button className="mt-3" size="sm" onClick={async () => { const x = await send("/api/admin/pricing", { op: "new_version", ...f, monthlyMinor: Number(f.monthlyMinor) }); say(x.ok, "Added (disabled).", x.json?.reason); reload(); }}>Add version</Button>
          </Panel>
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Weekly review */
export function WeeklyAdmin() {
  const { data, state } = useAdmin<{ asOf: string; sections: Array<{ title: string; lines: string[] }>; decisions: Array<{ verdict: string; text: string }> }>("/api/admin/weekly");
  return (
    <div className="flex flex-col gap-6">
      <PageHead title="Weekly commercial review" sub="This week against last week, from internal numbers only." />
      <LoadState state={state} />
      {data && (
        <>
          <Panel title="Decisions">
            <ul className="flex flex-col gap-2 text-[14px]">{data.decisions.map((d, i) => (<li key={i}><Badge>{d.verdict}</Badge> {d.text}</li>))}</ul>
          </Panel>
          <div className="grid gap-6 lg:grid-cols-2">
            {data.sections.map((s) => (
              <Panel key={s.title} title={s.title}>
                <ul className="flex flex-col gap-1 text-[14px]">{s.lines.map((l, i) => (<li key={i}>{l}</li>))}</ul>
              </Panel>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
