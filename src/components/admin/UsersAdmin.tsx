"use client";
import { useState } from "react";
import { Gem, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { TextField } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { countryName } from "@/data";
import { adminPost, ago, useAdmin, type AdminUser } from "@/lib/adminApi";
import { Panel } from "./Panel";

/** Admin › People: every account, with plan and activity. Give or remove Plus (e.g. for partners, winners, refunds). */
export function UsersAdmin() {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const { data, state, reload } = useAdmin<{ users: AdminUser[]; total: number }>(`/api/admin/users${query ? `?q=${encodeURIComponent(query)}` : ""}`);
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

      {state === "offline" && <p className="rounded-md bg-surface-2 px-4 py-3 text-[14px] text-ink-3">Accounts appear when the site is connected to Supabase.</p>}
      {state === "error" && <p className="rounded-md bg-warning-soft px-4 py-3 text-[14px] text-warning">Couldn’t load accounts. Refresh to try again.</p>}

      {data && (
        <Panel title="Accounts" meta="Plus given here is marked “admin”. Paid Plus will be marked by the payment provider.">
          {data.users.length === 0 ? (
            <p className="text-[14px] text-ink-3">No accounts match.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {data.users.map((u) => (
                <li key={u.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-[15px] font-semibold text-ink">{u.name || u.email}</span>
                      {u.plus && (
                        <Badge tone="accent" icon={<Gem aria-hidden />}>
                          Plus{u.plusUntil ? ` to ${new Date(u.plusUntil).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}
                        </Badge>
                      )}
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
        </Panel>
      )}
    </div>
  );
}
