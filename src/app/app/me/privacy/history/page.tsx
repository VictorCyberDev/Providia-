"use client";
import { useMemo, useState } from "react";
import { Cookie, FileClock, UserRound } from "lucide-react";
import { Segmented } from "@/components/ui/Segmented";
import { Badge } from "@/components/ui/Badge";
import { StateView } from "@/components/ui/States";
import { Button } from "@/components/ui/Button";
import { SubPage } from "@/components/account/SubPage";
import { ACTION_LABEL, fmtDate, fmtDateTime, logKeyLabel, VARIANT_LABEL, versionLabel } from "@/components/account/format";
import { POLICY, useStore, type ConsentLogEntry, type State } from "@/lib/store";
import { cn } from "@/lib/cn";

const selLog = (s: State) => s.consentLog;
const selCountry = (s: State) => s.profile.country;

type Filter = "all" | "account" | "cookie";
const POSITIVE = new Set(["accepted", "turned-on", "agreed"]);

export default function ConsentHistoryPage() {
  const log = useStore(selLog);
  const country = useStore(selCountry);
  const [filter, setFilter] = useState<Filter>("all");

  const groups = useMemo(() => {
    const list = [...log].filter((e) => filter === "all" || e.layer === filter).sort((a, b) => b.at - a.at);
    const out: Array<{ day: string; items: ConsentLogEntry[] }> = [];
    for (const e of list) {
      const day = fmtDate(e.at, country);
      const g = out[out.length - 1];
      if (g && g.day === day) g.items.push(e);
      else out.push({ day, items: [e] });
    }
    return out;
  }, [log, filter, country]);

  return (
    <SubPage back="/app/me/privacy" backLabel="Privacy & Data" title="Consent history" subtitle="Every choice you’ve made, with the date, the policy version and where you made it.">
      <Segmented<Filter>
        label="Show"
        value={filter}
        onChange={setFilter}
        className="mb-5 flex w-full sm:inline-flex sm:w-auto"
        options={[
          { value: "all", label: `All · ${log.length}` },
          { value: "account", label: "Account" },
          { value: "cookie", label: "Cookies" },
        ]}
      />

      {groups.length === 0 ? (
        <StateView
          icon={<FileClock />}
          title={filter === "cookie" ? "No cookie choices on record" : "Nothing logged yet"}
          body={filter === "cookie" ? "Cookie choices are logged when you answer the banner or change Cookie settings." : "Changes appear here the moment you make them."}
          action={
            <Button variant="secondary" size="md" href="/app/me/privacy">
              Back to Privacy & Data
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <section key={g.day}>
              <h2 className="mb-2 px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">{g.day}</h2>
              <ol className="overflow-hidden rounded-lg bg-surface shadow-1 [&>*+*]:hairline-t">
                {g.items.map((e, i) => (
                  <li key={`${e.at}-${e.key}-${i}`} className="flex gap-3.5 px-4 py-3.5">
                    <span
                      aria-hidden
                      className={cn("mt-0.5 grid size-9 shrink-0 place-items-center rounded-[11px] [&_svg]:size-[18px]", e.layer === "cookie" ? "bg-surface-3 text-ink-2" : "bg-accent-soft text-accent-soft-ink")}
                    >
                      {e.layer === "cookie" ? <Cookie strokeWidth={1.8} /> : <UserRound strokeWidth={1.8} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="text-[15px] font-semibold text-ink">{logKeyLabel(e.layer, e.key)}</p>
                        <Badge tone={POSITIVE.has(e.action) ? "accent" : "neutral"}>{ACTION_LABEL[e.action] ?? e.action}</Badge>
                      </div>
                      <p className="mt-1 text-[13px] leading-5 text-ink-2 tabular">
                        {fmtDateTime(e.at, country)} · {versionLabel(e.layer, e.key, e.version)}
                      </p>
                      <p className="text-[13px] leading-5 text-ink-3">
                        {e.layer === "cookie" ? "This device" : "Your account"} · {VARIANT_LABEL[e.variant] ?? e.variant} · Region {e.region === "default" ? "outside EEA/UK" : e.region === "tcf" ? "EEA/UK (TCF)" : e.region}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}

      <section className="mt-8 rounded-lg bg-surface-2 p-4">
        <h2 className="text-[15px] font-semibold text-ink">Current versions</h2>
        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm text-ink-2 sm:grid-cols-4">
          {[
            ["Terms", POLICY.terms],
            ["Privacy Policy", POLICY.privacy],
            ["Cookie Policy", POLICY.cookies],
            ["Consent card", POLICY.consentCard],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-[13px] text-ink-3">{k}</dt>
              <dd className="font-medium tabular">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-[13px] leading-5 text-ink-3">Cookie choices belong to this device. Account choices follow you when you log in elsewhere.</p>
      </section>
    </SubPage>
  );
}
