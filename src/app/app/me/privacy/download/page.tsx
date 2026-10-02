"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Download, FileJson, Info, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { Note, SubPage } from "@/components/account/SubPage";
import { fmtClock, fmtDateTime } from "@/components/account/format";
import { actions, getState, setState, useStore, type State } from "@/lib/store";
import { supabase } from "@/lib/supabase/client";
import { useOnline } from "@/lib/useOnline";
import { cn } from "@/lib/cn";

type Scope = "all" | "profile";
const selExport = (s: State) => s.dataExport;
const selCountry = (s: State) => s.profile.country;
const H48 = 48 * 3_600_000;
const STEPS = ["Collecting your profile and results", "Adding applications, drafts and letters", "Listing your documents", "Packing consents and history"];

/** Everything the person owns, from this browser's store. Credentials are never exported (only whether a password is set). */
function buildExport(scope: Scope) {
  const s = getState();
  const { passwordHash, ...account } = s.user ?? ({} as NonNullable<State["user"]>);
  const core = {
    format: "providia-export/1",
    exportedAt: new Date().toISOString(),
    scope: scope === "all" ? "everything" : "profile-and-applications",
    note: "Export of your Providia data: this device's copy below, and everything held on Providia's servers under serverRecords.",
    account: s.user ? { ...account, passwordSet: Boolean(passwordHash) } : null,
    profile: s.profile,
    savedOpportunities: s.saved,
    applications: s.applications,
    letters: s.letters,
  };
  if (scope === "profile") return core;
  return {
    ...core,
    documents: s.vault.map((d) => ({
      name: d.name,
      type: d.type,
      sizeBytes: d.size,
      mime: d.mime,
      addedAt: new Date(d.addedAt).toISOString(),
      note: d.note ?? null,
      usedIn: d.usedIn,
      file: "Open it from Vault to save a copy of the file itself.",
    })),
    accountConsents: s.consents,
    cookieConsentOnThisDevice: s.cookieConsent,
    consentLog: s.consentLog,
    notifications: s.notices,
    notificationSettings: s.notifications,
    routines: s.routines,
    security: { devices: s.security.devices, passkey: s.security.passkey, appLock: s.security.appLock, alerts: s.security.alerts },
    settings: s.settings,
    plan: s.plan,
    privacyComplaints: s.complaints ?? [],
    hiddenListings: s.hidden,
    recentSearches: s.recentSearches,
    deletion: s.deletion,
  };
}

function sizeOf(scope: Scope) {
  const bytes = new Blob([JSON.stringify(buildExport(scope), null, 2)]).size;
  return bytes < 1024 ? `${bytes} B` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function DownloadPage() {
  const existing = useStore(selExport);
  const country = useStore(selCountry);
  const online = useOnline();
  const [scope, setScope] = useState<Scope>(existing?.scope ?? "all");
  const [phase, setPhase] = useState<"idle" | "preparing" | "ready">(() => (existing && Date.now() - existing.readyAt < H48 ? "ready" : "idle"));
  const [step, setStep] = useState(0);
  const timers = useRef<number[]>([]);
  const sizes = useMemo(() => ({ all: sizeOf("all"), profile: sizeOf("profile") }), []);
  const docCount = getState().vault.length;

  useEffect(() => () => timers.current.forEach((t) => clearTimeout(t)), []);

  const prepare = () => {
    setPhase("preparing");
    setStep(0);
    STEPS.forEach((_, i) => timers.current.push(window.setTimeout(() => setStep(i + 1), 450 * (i + 1))));
    timers.current.push(
      window.setTimeout(() => {
        setState((s) => ({ ...s, dataExport: { scope, readyAt: Date.now() } }));
        actions.notify({ kind: "system", title: "Your data download is ready", body: "Available for 48 hours in Me › Privacy & Data.", href: "/app/me/privacy/download" });
        setPhase("ready");
      }, 450 * (STEPS.length + 1)),
    );
  };

  const download = async () => {
    const sc = existing?.scope ?? scope;
    // Server records (account, plan, consents, referrals, messages, document list) plus this device's copy.
    let server: unknown = null;
    const sb = supabase();
    const { data: sess } = sb ? await sb.auth.getSession() : { data: { session: null } };
    if (sess.session) {
      const res = await fetch("/api/account/export", { headers: { Authorization: `Bearer ${sess.session.access_token}` } }).catch(() => null);
      if (res?.ok) server = await res.json().catch(() => null);
      else {
        toast("We couldn’t reach the server, so this file only has what’s on this device. Try again online for everything.", { tone: "info" });
      }
    }
    const data = { ...buildExport(sc), ...(server ? { serverRecords: server } : {}) };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `providia-data-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast("Download started");
  };

  const expires = existing ? existing.readyAt + H48 : 0;

  return (
    <SubPage back="/app/me/privacy" backLabel="Privacy & Data" icon={<Download />} title="Get a copy of your data" subtitle="Profile, results, applications, consents and a list of your documents, in a portable format.">
      {phase === "ready" && existing ? (
        <div className="space-y-4">
          <div className="rounded-lg bg-surface p-4 shadow-1">
            <div className="flex items-center gap-3.5">
              <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-accent-soft text-accent-soft-ink">
                <FileJson className="size-[22px]" strokeWidth={1.8} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[17px] font-semibold text-ink">Your download is ready</p>
                <p className="text-sm text-ink-3">
                  {existing.scope === "all" ? "Everything" : "Profile and applications only"} · JSON · {sizes[existing.scope]}
                </p>
              </div>
            </div>
            <p className="mt-3 text-sm leading-5 text-ink-2">
              Prepared {fmtDateTime(existing.readyAt, country)}. Available until {fmtClock(expires, country)} on {fmtDateTime(expires, country).split(",")[0]}.
            </p>
          </div>
          <Button block icon={<Download />} onClick={download}>
            Download my data
          </Button>
          <Button
            block
            variant="text"
            onClick={() => {
              setState((s) => ({ ...s, dataExport: null }));
              setPhase("idle");
            }}
          >
            Prepare a new copy
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <fieldset className="space-y-2.5" disabled={phase === "preparing"}>
            <legend className="sr-only">What to include</legend>
            <RadioCard
              name="dl"
              checked={scope === "all"}
              onChange={() => setScope("all")}
              title="Everything"
              sub={`JSON + list of your ${docCount} document${docCount === 1 ? "" : "s"} · ~${sizes.all}`}
            />
            <RadioCard name="dl" checked={scope === "profile"} onChange={() => setScope("profile")} title="Profile and applications only" sub={`JSON · ~${sizes.profile}`} />
          </fieldset>

          {phase === "preparing" ? (
            <div className="rounded-lg bg-surface p-4 shadow-1" aria-live="polite">
              <ol className="space-y-2.5">
                {STEPS.map((label, i) => {
                  const done = step > i;
                  const active = step === i;
                  return (
                    <li key={label} className={cn("flex items-center gap-2.5 text-[15px]", done ? "text-ink" : active ? "text-ink-2" : "text-ink-3")}>
                      {done ? (
                        <Check aria-hidden className="size-[18px] text-accent" strokeWidth={2.2} />
                      ) : active ? (
                        <Loader2 aria-hidden className="size-[18px] animate-spin text-ink-3" />
                      ) : (
                        <span aria-hidden className="mx-[5px] size-2 rounded-full bg-line-strong" />
                      )}
                      {label}
                      <span className="sr-only">{done ? " — done" : active ? " — in progress" : ""}</span>
                    </li>
                  );
                })}
              </ol>
            </div>
          ) : (
            <Note icon={<Info />}>
              We’ll gather your data from your account and this device into one file and download it to you.
            </Note>
          )}

          {!online && <Note tone="warning">You’re offline. The export still works, because your data is on this device.</Note>}

          <Button block loading={phase === "preparing"} onClick={prepare}>
            {phase === "preparing" ? "Preparing…" : "Prepare download"}
          </Button>
        </div>
      )}
    </SubPage>
  );
}

function RadioCard({ name, checked, onChange, title, sub }: { name: string; checked: boolean; onChange: () => void; title: string; sub: string }) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-center gap-3.5 rounded-[18px] border-[1.5px] bg-surface p-4 transition-[border-color,box-shadow] duration-150",
        checked ? "border-accent shadow-[0_0_0_4px_var(--pv-accent-soft)]" : "border-line hover:border-line-strong",
      )}
    >
      <input type="radio" name={name} checked={checked} onChange={onChange} className="size-5 shrink-0 accent-[var(--pv-accent)]" />
      <span className="min-w-0">
        <span className="block text-[17px] font-semibold text-ink">{title}</span>
        <span className="block text-sm text-ink-3">{sub}</span>
      </span>
    </label>
  );
}
