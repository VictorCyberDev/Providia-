"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FlaskConical, RotateCcw, UserRound } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Switch } from "@/components/ui/Switch";
import { toast } from "@/components/ui/Toast";
import { chideraState } from "@/lib/demoSeed";
import { cn } from "@/lib/cn";
import { getState, replaceState, resetState, setState, useHydrated, useStore, type EmailQuotaState, type State } from "@/lib/store";

const selAdmin = (s: State) => s.admin;

const QUOTA_OPTIONS: Array<{ value: EmailQuotaState; label: string; effect: string }> = [
  { value: "ok", label: "Normal", effect: "Codes arrive in seconds. Sign-up and new-device screens behave as usual." },
  {
    value: "slow",
    label: "Slow delivery",
    effect: "The code screen (/verify) says “Your code is on its way”, updates itself, and offers Continue with Google instead (3B.1).",
  },
  {
    value: "capped",
    label: "Daily cap reached",
    effect: "Code requests on sign-up, new device and forgot password show “We’re sending a lot of codes right now” with password and Google log-in, plus notify-me by push (3B.2).",
  },
  { value: "queued", label: "Queued", effect: "The code screen shows “You’re in the queue” with an estimated send time; sign-up details are kept (3B.3)." },
];

const SYSTEM_PAGES = [
  ["/nope", "404"],
  ["/demo-500", "500"],
  ["/forbidden", "403"],
  ["/session-expired", "Session expired"],
  ["/offline", "Offline"],
  ["/maintenance", "Maintenance"],
  ["/too-many-attempts", "Too many attempts"],
  ["/payment-failed", "Payment failed"],
] as const;

/** Hidden demo toggles — clearly separated from real admin work. Persisted in the demo store. */
export function DemoControls() {
  const router = useRouter();
  const hydrated = useHydrated();
  const admin = useStore(selAdmin);
  const quota = hydrated ? admin.emailQuota : "ok";
  const maintenance = hydrated ? admin.maintenance : false;

  return (
    <section
      id="demo"
      aria-labelledby="demo-h"
      className="flex scroll-mt-32 flex-col gap-5 rounded-lg border-2 border-dashed border-line-strong bg-bg p-5 sm:p-[22px] lg:scroll-mt-6"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-sm bg-gold-soft text-gold" aria-hidden>
          <FlaskConical className="size-5" strokeWidth={1.8} />
        </span>
        <div>
          <h2 id="demo-h" className="text-[17px] font-bold leading-[22px]">
            Hidden demo toggles
          </h2>
          <p className="mt-1 text-[13px] leading-[18px] text-ink-3">For demos only. They change what this browser shows; no real email or user is affected.</p>
        </div>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-[15px] font-semibold">Email quota state</legend>
        <div className="grid gap-2 md:grid-cols-2">
          {QUOTA_OPTIONS.map((o) => {
            const on = quota === o.value;
            return (
              <label
                key={o.value}
                className={cn(
                  "flex cursor-pointer gap-3 rounded-md border-[1.5px] bg-surface p-3.5 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--pv-focus)]",
                  on ? "border-accent" : "border-line hover:border-line-strong",
                )}
              >
                <input
                  type="radio"
                  name="email-quota"
                  value={o.value}
                  checked={on}
                  onChange={() => {
                    setState((s) => ({ ...s, admin: { ...s.admin, emailQuota: o.value } }));
                    toast(`Email quota: ${o.label}.`);
                  }}
                  className="mt-0.5 size-5 shrink-0 accent-[var(--pv-accent)]"
                />
                <span>
                  <span className="block text-[15px] font-semibold">{o.label}</span>
                  <span className="mt-0.5 block text-[13px] leading-[18px] text-ink-3">{o.effect}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="overflow-hidden rounded-md bg-surface shadow-1">
        <Switch
          checked={maintenance}
          onChange={(v) => {
            setState((s) => ({ ...s, admin: { ...s.admin, maintenance: v } }));
            toast(v ? "Maintenance on. Signed-in pages now go to /maintenance." : "Maintenance off.");
          }}
          label="Maintenance mode"
          description={
            <>
              Signed-in app pages redirect to{" "}
              <Link href="/maintenance" className="font-semibold text-accent-soft-ink underline underline-offset-2">
                /maintenance
              </Link>
              , which has an “Exit maintenance” button in demo mode.
            </>
          }
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          size="md"
          icon={<UserRound strokeWidth={1.8} aria-hidden />}
          onClick={() => {
            const s = getState();
            replaceState(chideraState({ settings: s.settings, cookieConsent: s.cookieConsent, admin: s.admin }));
            router.push("/app");
          }}
        >
          Explore as Chidera
        </Button>
        <Button
          size="md"
          variant="secondary"
          icon={<RotateCcw strokeWidth={1.8} aria-hidden />}
          onClick={() => {
            resetState();
            toast("Demo data reset on this device.");
          }}
        >
          Reset demo data
        </Button>
      </div>

      <div>
        <p className="text-[13px] font-semibold text-ink-2">Preview system pages</p>
        <ul className="mt-2 flex flex-wrap gap-2">
          {SYSTEM_PAGES.map(([href, label]) => (
            <li key={href}>
              <Link href={href} className="inline-flex h-10 items-center rounded-full bg-surface px-3.5 text-[13px] font-semibold text-ink-2 shadow-1 hover:text-ink">
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
