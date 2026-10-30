"use client";
import { useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { Gem, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { TextField } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { countryName } from "@/data";
import { adminPost, ago, useAdmin, type AdminUser } from "@/lib/adminApi";
import { SOURCE_LABEL, type EntitlementSource } from "@/domain/commercial/entitlement";
import { Panel } from "./Panel";

/** Admin › People: every account, with plan and activity. Give or remove Plus (e.g. for partners, winners, refunds). */
export function UsersAdmin() {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const params = useSearchParams();
  const router = useRouter();
  // Filters live in the URL so every dashboard card can link straight to the people behind its number.
  const filter = ["access", "source", "payer", "country", "since", "page"].flatMap((k) => (params.get(k) ? [`${k}=${encodeURIComponent(params.get(k) as string)}`] : []));
  const qs = [...(query ? [`q=${encodeURIComponent(query)}`] : []), ...filter].join("&");
  const { data, state, reload } = useAdmin<{ users: AdminUser[]; total: number; matched: number; page: number; perPage: number }>(`/api/admin/users${qs ? `?${qs}` : ""}`);
  const page = data?.page ?? 1;
  const go = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in patch)) next.delete("page");
    router.push(`/admin/users${next.toString() ? `?${next}` : ""}`);
  };
  const chips: Array<{ label: string; patch: Record<string, string | null>; on: boolean }> = [
    { label: "Everyone", patch: { access: null, source: null, payer: null, country: null, since: null }, on: !filter.length },
    { label: "Real active payers", patch: { payer: "1", access: null, source: null }, on: params.get("payer") === "1" },
    { label: "Plus access", patch: { access: "plus", payer: null, source: null }, on: params.get("access") === "plus" && !params.get("source") },
    { label: "Trial", patch: { source: "trial", payer: null, access: null }, on: params.get("source") === "trial" },
    { label: "Admin grant", patch: { source: "admin_grant", payer: null, access: null }, on: params.get("source") === "admin_grant" },
    { label: "Legacy unknown", patch: { source: "legacy_unknown", payer: null, access: null }, on: params.get("source") === "legacy_unknown" },
    { label: "Joined last 7 days", patch: { since: "7" }, on: params.get("since") === "7" },
  ];
  const [busy, setBusy] = useState<string | null>(null);

  const setPlus = async (u: AdminUser, on: boolean, days = 0) => {
    setBusy(u.id);
    const ok = await adminPost("/api/admin/users", { userId: u.id, action: on ? "plus-on" : "plus-off", days });
    setBusy(null);
    toast(ok ? (on ? `${u.email} is now on Plus${days ? ` for ${days} days` : ""}.` : `${u.email} is back on Free.`) : "Couldn’t change the plan. Try again.", ok ? undefined : { tone: "error" });
    if (ok) reload();
  };

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-[28px] font-[720] leading-[34px] tracking-[-0.03em] text-ink">People</h1>
        <p className="mt-1 text-[15px] text-ink-3">{data ? `${data.total} account${data.total === 1 ? "" : "s"}` : "Every account on Providia."} Newest first.</p>
      </header>

      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(q.trim());
        }}
      >
        <div className="min-w-0 flex-1">
          <TextField label="Search by email, name or school" value={q} onChange={(e) => setQ(e.target.value)} leading={<Search aria-hidden className="size-4" />} />
        </div>
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter people">
        {chips.map((c) => (
          <button key={c.label} type="button" aria-pressed={c.on} onClick={() => go(c.patch)} className={`rounded-full px-3 py-1.5 text-[13px] font-semibold ${c.on ? "bg-ink text-surface" : "bg-surface-2 text-ink-2"}`}>
            {c.label}
          </button>
        ))}
      </div>

      {state === "offline" && <p className="rounded-md bg-surface-2 px-4 py-3 text-[14px] text-ink-3">Accounts appear when the site is connected to Supabase.</p>}
      {state === "error" && <p className="rounded-md bg-warning-soft px-4 py-3 text-[14px] text-warning">Couldn’t load accounts. Refresh to try again.</p>}

      {data && (
        <Panel title="Accounts" meta={`${data.matched} match${data.matched === 1 ? "es" : ""}. Plus access and payment are separate: only verified payments count as paid.`}>
          {data.users.length === 0 ? (
            <p className="text-[14px] text-ink-3">No accounts match.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {data.users.map((u) => (
                <li key={u.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <Link href={`/admin/users/${u.id}`} className="truncate text-[15px] font-semibold text-ink underline-offset-2 hover:underline">
                        {u.name || u.email}
                      </Link>
                      {u.plus && (
                        <Badge tone="accent" icon={<Gem aria-hidden />}>
                          Plus · {SOURCE_LABEL[u.plusSource as EntitlementSource] ?? "Unknown"}
                          {u.plusUntil ? ` to ${new Date(u.plusUntil).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}
                        </Badge>
                      )}
                      {u.realActivePayer ? <Badge tone="accent">Paid</Badge> : u.personallyPaid ? <Badge>Paid before</Badge> : null}
                      {u.admin && <Badge>Admin</Badge>}
                    </p>
                    <p className="truncate text-[13px] leading-5 text-ink-3">
                      {u.name ? `${u.email} · ` : ""}
                      {[u.country && countryName(u.country), u.level, u.institution].filter(Boolean).join(" · ") || "Profile not filled in"}
                    </p>
                    <p className="text-[12px] leading-4 text-ink-3">
                      Joined {ago(u.createdAt)} with {u.method === "google" ? "Google" : "email"} · last sign-in {ago(u.lastSignIn)}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    {u.plus ? (
                      <Button size="sm" variant="secondary" loading={busy === u.id} onClick={() => void setPlus(u, false)}>
                        Remove Plus
                      </Button>
                    ) : (
                      <>
                        <Button size="sm" variant="secondary" loading={busy === u.id} onClick={() => void setPlus(u, true, 30)}>
                          Plus 30 days
                        </Button>
                        <Button size="sm" variant="quiet" disabled={busy === u.id} onClick={() => void setPlus(u, true, 0)}>
                          Plus, no end
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {data.matched > data.perPage && (
            <nav className="flex items-center justify-between pt-2 text-[14px]" aria-label="Pages">
              <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => go({ page: String(page - 1) })}>
                Previous
              </Button>
              <span className="text-ink-3">
                Page {page} of {Math.ceil(data.matched / data.perPage)}
              </span>
              <Button size="sm" variant="secondary" disabled={page * data.perPage >= data.matched} onClick={() => go({ page: String(page + 1) })}>
                Next
              </Button>
            </nav>
          )}
        </Panel>
      )}
    </div>
  );
}
