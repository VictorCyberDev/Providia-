"use client";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { countryName } from "@/data";
import { SOURCE_LABEL, type EntitlementSource } from "@/domain/commercial/entitlement";
import { ago, useAdmin } from "@/lib/adminApi";
import { Panel } from "./Panel";

interface TouchView { channel: string; source: string | null; medium: string | null; campaign: string | null; referrerHost: string | null; landing: string | null; at: string | null }

interface Detail {
  identity: { id: string; email: string; name: string; country: string; level: string; course: string; institution: string; method: string; createdAt: string; lastSignIn: string | null; admin: boolean };
  acquisition: { recorded: boolean; firstTouch: TouchView | null; lastTouch: TouchView | null; channel: string | null; campaign: string | null; referrerId: string | null; ambassadorId: string | null; note: string | null };
  commercial: {
    accessPlan: "plus" | "free";
    entitlementSource: EntitlementSource;
    entitlementStatus: string;
    personallyPaid: boolean;
    sponsoredPaid: boolean;
    realActivePayer: boolean;
    verifiedPayments: number;
    refundedPayments: number;
    verifiedRevenueMinor: Record<string, number>;
    latestPaymentAt: string | null;
    currentExpiry: string | null;
    indefinite: boolean;
    payments: Array<{ reference: string; provider: string; amountMinor: number | null; currency: string | null; status: string; paidAt: string | null; refundedAt: string | null }>;
  };
  activity: { applications: number; enrollments: Array<{ slug: string; enrolled_at: string }>; careerGoals: number };
  referrals: { code: string | null; referredBy: string | null; signups: number; activated: number; rewards: Array<{ activated_count: number; basis: string; granted_at: string }> };
  timeline: Array<{ at: string; label: string }>;
}

const money = (minor: number, cur: string) => `${cur} ${(minor / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "none");

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-[14px]">
      <dt className="text-ink-3">{k}</dt>
      <dd className="text-right font-medium text-ink">{v}</dd>
    </div>
  );
}

/** Admin › People › one person: identity, acquisition, commercial truth, activity, referrals and a timeline. Read-only. */
export function UserDetail({ id }: { id: string }) {
  const { data, state } = useAdmin<Detail>(`/api/admin/users/${id}`);
  return (
    <div className="flex flex-col gap-6">
      <Link href="/admin/users" className="inline-flex items-center gap-1.5 text-[14px] text-ink-3 hover:text-ink">
        <ArrowLeft aria-hidden className="size-4" /> People
      </Link>
      {state === "loading" && <p className="text-[14px] text-ink-3">Loading…</p>}
      {state === "error" && <p className="rounded-md bg-warning-soft px-4 py-3 text-[14px] text-warning">Couldn’t load this person.</p>}
      {state === "offline" && <p className="rounded-md bg-surface-2 px-4 py-3 text-[14px] text-ink-3">Accounts appear when the site is connected to Supabase.</p>}
      {data && (
        <>
          <header>
            <h1 className="text-[28px] font-[720] leading-[34px] tracking-[-0.03em] text-ink">{data.identity.name || data.identity.email}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-[14px] text-ink-3">
              {data.identity.email}
              {data.identity.admin && <Badge>Admin</Badge>}
              <Badge tone={data.commercial.accessPlan === "plus" ? "accent" : undefined}>{data.commercial.accessPlan === "plus" ? "Plus access" : "Free"}</Badge>
              <Badge>{data.commercial.personallyPaid ? "Personally paid" : "Not personally paid"}</Badge>
            </p>
          </header>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Commercial" meta="Access and payment are separate. Access can come from a grant, trial or reward; only verified money counts as paid.">
              <dl className="divide-y divide-line">
                <Row k="Access" v={data.commercial.accessPlan === "plus" ? "Plus" : "Free"} />
                <Row k="Access source" v={SOURCE_LABEL[data.commercial.entitlementSource]} />
                <Row k="Access status" v={data.commercial.entitlementStatus} />
                <Row k="Expires" v={data.commercial.indefinite ? "No end date" : date(data.commercial.currentExpiry)} />
                <Row k="Personally paid" v={data.commercial.personallyPaid ? "Yes" : "No"} />
                <Row k="Sponsored (paid by an organisation)" v={data.commercial.sponsoredPaid ? "Yes" : "No"} />
                <Row k="Real active payer" v={data.commercial.realActivePayer ? "Yes" : "No"} />
                <Row k="Verified payments / refunded" v={`${data.commercial.verifiedPayments} / ${data.commercial.refundedPayments}`} />
                <Row k="Lifetime verified revenue" v={Object.keys(data.commercial.verifiedRevenueMinor).length ? Object.entries(data.commercial.verifiedRevenueMinor).map(([c, m]) => money(m, c)).join(", ") : "none"} />
                <Row k="Latest successful payment" v={date(data.commercial.latestPaymentAt)} />
              </dl>
              {data.commercial.payments.length > 0 && (
                <ul className="mt-2 flex flex-col divide-y divide-line text-[13px]">
                  {data.commercial.payments.map((p) => (
                    <li key={p.reference} className="flex flex-wrap justify-between gap-2 py-2">
                      <span className="font-mono text-ink-3">{p.reference}</span>
                      <span>
                        {p.currency ?? "NGN"} {((p.amountMinor ?? 0) / 100).toLocaleString("en-GB")} · {p.refundedAt ? "refunded" : p.status} · {date(p.paidAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Identity">
              <dl className="divide-y divide-line">
                <Row k="Country (declared)" v={data.identity.country ? countryName(data.identity.country) : "Unknown"} />
                <Row k="Institution" v={data.identity.institution || "Not given"} />
                <Row k="Course / level" v={[data.identity.course, data.identity.level].filter(Boolean).join(" · ") || "Not given"} />
                <Row k="Joined" v={`${date(data.identity.createdAt)} with ${data.identity.method === "google" ? "Google" : "email"}`} />
                <Row k="Last sign-in" v={ago(data.identity.lastSignIn)} />
              </dl>
            </Panel>

            <Panel title="Acquisition" meta="Only what was recorded. Legacy visitors stay unknown.">
              {data.acquisition.recorded ? (
                <dl className="divide-y divide-line">
                  {data.acquisition.firstTouch && <Row k="First touch" v={`${data.acquisition.firstTouch.channel}${data.acquisition.firstTouch.campaign ? ` · ${data.acquisition.firstTouch.campaign}` : ""} · ${data.acquisition.firstTouch.landing ?? "/"}`} />}
                  {data.acquisition.lastTouch && <Row k="Last touch" v={`${data.acquisition.lastTouch.channel}${data.acquisition.lastTouch.campaign ? ` · ${data.acquisition.lastTouch.campaign}` : ""} · ${data.acquisition.lastTouch.landing ?? "/"}`} />}
                  <Row k="Invite channel" v={data.acquisition.channel ?? "none"} />
                  <Row k="Campaign" v={data.acquisition.campaign ?? "none"} />
                  <Row k="Referred by" v={data.acquisition.referrerId ? <Link className="underline" href={`/admin/users/${data.acquisition.referrerId}`}>open referrer</Link> : "none"} />
                  <Row k="Ambassador" v={data.acquisition.ambassadorId ? "yes" : "no"} />
                </dl>
              ) : (
                <p className="text-[14px] text-ink-3">{data.acquisition.note}</p>
              )}
            </Panel>

            <Panel title="Product activity">
              <dl className="divide-y divide-line">
                <Row k="Applications tracked" v={data.activity.applications} />
                <Row k="Courses enrolled" v={data.activity.enrollments.length} />
                <Row k="Active career goals" v={data.activity.careerGoals} />
              </dl>
            </Panel>

            <Panel title="Referrals">
              <dl className="divide-y divide-line">
                <Row k="Referral code" v={data.referrals.code ?? "none"} />
                <Row k="Signups from this person" v={data.referrals.signups} />
                <Row k="Of which activated" v={data.referrals.activated} />
                <Row k="Rewards granted" v={data.referrals.rewards.length} />
              </dl>
            </Panel>

            <Panel title="Timeline" className="lg:col-span-2">
              <ol className="flex flex-col divide-y divide-line">
                {data.timeline.map((e, i) => (
                  <li key={i} className="flex gap-4 py-2 text-[14px]">
                    <time className="w-28 shrink-0 text-ink-3">{date(e.at)}</time>
                    <span>{e.label}</span>
                  </li>
                ))}
              </ol>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
