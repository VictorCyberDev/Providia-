"use client";
import { ago, useAdmin, type AdminSummary } from "@/lib/adminApi";
import { BarList, Panel } from "./Panel";

/** Admin › System: the scholarship collector's pipeline and recent errors from the site. */
export function SystemAdmin() {
  const { data, state } = useAdmin<AdminSummary>("/api/admin/summary");
  const c = data?.collector;
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-[28px] font-[720] leading-[34px] tracking-[-0.03em] text-ink">System</h1>
        <p className="mt-1 text-[15px] text-ink-3">The collector finds posts every 6 hours, checks a few every 10 minutes against official pages, and the daily run publishes them.</p>
      </header>
      {state === "offline" && <p className="rounded-md bg-surface-2 px-4 py-3 text-[14px] text-ink-3">System figures appear when the site is connected to Supabase.</p>}
      {state === "error" && <p className="rounded-md bg-warning-soft px-4 py-3 text-[14px] text-warning">Couldn’t load system figures. Refresh to try again.</p>}

      {c && (
        <div className="grid gap-6 xl:grid-cols-2">
          <Panel id="collector" title="Collector" meta={`Listings last changed ${ago(c.changedAt)} · site last rebuilt ${ago(c.deployedAt)}`}>
            <BarList
              label="Posts by outcome"
              rows={[
                { label: "Waiting to check", value: c.statuses.queued ?? 0 },
                { label: "Added as listings", value: c.statuses.added ?? 0 },
                { label: "Duplicates", value: c.statuses.duplicate ?? 0 },
                { label: "Rejected", value: c.statuses.rejected ?? 0 },
              ]}
            />
            <p className="text-[13px] text-ink-3">
              {c.posts} posts seen · {c.live} collected listings live. Rejected means the official page didn’t confirm it, it had closed, or it wasn’t a real scholarship.
            </p>
          </Panel>
          <Panel id="errors" title="Errors" meta={`${data.errors.last24} in the last 24 hours. New kinds are emailed to you; new M1 events include their deployment identity.`}>
            {data.errors.recent.length === 0 ? (
              <p className="text-[14px] text-ink-3">No errors recorded.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-line">
                {data.errors.recent.map((e) => (
                  <li key={e.id} className="py-2.5">
                    <p className="line-clamp-2 break-words text-[14px] font-medium text-ink">{e.message}</p>
                    <p className="text-[12px] text-ink-3">
                      {e.source}
                      {e.path ? ` · ${e.path}` : ""}
                      {e.gitSha ? ` · ${e.gitSha.slice(0, 8)}` : e.deploymentId ? ` · ${e.deploymentId.slice(0, 12)}` : " · pre-M1 release id unavailable"} · {ago(e.at)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
