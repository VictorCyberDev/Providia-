"use client";
import { useState } from "react";
import { FileLock2 } from "lucide-react";
import { Switch } from "@/components/ui/Switch";
import { Group } from "@/components/ui/Card";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { services } from "@/services";
import { actions, getState, setState, useStore, type AccountConsentKey, type State } from "@/lib/store";
import { CONSENT_META, fmtDateTime } from "./format";

const selConsents = (s: State) => s.consents;
const selCountry = (s: State) => s.profile.country;
const selVaultCount = (s: State) => s.vault.length;

const ORDER: AccountConsentKey[] = ["personalise", "aiProfile", "anonImprove", "reminders", "documents", "digest"];
const VARIANT = "me-privacy";

/** Apply an account-consent change, keeping mirrored settings (digest) in sync. */
export function applyConsent(key: AccountConsentKey, on: boolean, variant = VARIANT) {
  actions.setAccountConsent(key, on, variant);
  if (key === "digest") setState((s) => ({ ...s, notifications: { ...s.notifications, digest: on } }));
}

/** Live account-consent switches: "On since …", one tap to give or withdraw. */
export function ConsentList() {
  const consents = useStore(selConsents);
  const country = useStore(selCountry);
  const vaultCount = useStore(selVaultCount);
  const [docSheet, setDocSheet] = useState(false);
  const [busy, setBusy] = useState(false);

  const toggle = (key: AccountConsentKey, on: boolean) => {
    if (key === "documents" && !on) {
      setDocSheet(true);
      return;
    }
    applyConsent(key, on);
    toast(`${CONSENT_META[key].label}: ${on ? "on" : "off"}`, {
      action: { label: "Undo", onClick: () => applyConsent(key, !on) },
    });
  };

  const withdrawDocs = async (deleteFiles: boolean) => {
    setBusy(true);
    applyConsent("documents", false);
    if (deleteFiles) {
      const docIds = getState().vault.map((d) => d.id);
      await Promise.all(docIds.map((id) => services.storage.remove(id).catch(() => undefined)));
      setState((s) => ({ ...s, vault: [] }));
      actions.logConsent({ layer: "account", key: "documents", action: "withdrawn", version: getState().consents.documents.version, variant: `${VARIANT}:deleted-files` });
    }
    setBusy(false);
    setDocSheet(false);
    toast(deleteFiles ? `Withdrawn. ${ids(vaultCount)} deleted.` : "Withdrawn. Your files are locked until you delete them.");
  };

  return (
    <>
      <Group title="Your consents" footer="Withdrawing takes effect from your next action. Every change is logged with its date and policy version.">
        {ORDER.map((key) => {
          const c = consents[key];
          const status = c.on && c.since ? `On since ${fmtDateTime(c.since, country)}` : "Off";
          return (
            <Switch
              key={key}
              label={CONSENT_META[key].label}
              description={
                <>
                  <span className="block text-ink-2">{status}</span>
                  <span className="block">{CONSENT_META[key].description}</span>
                </>
              }
              checked={c.on}
              onChange={(v) => toggle(key, v)}
            />
          );
        })}
      </Group>

      <Sheet
        open={docSheet}
        onClose={() => setDocSheet(false)}
        title="Withdraw documents & results storage?"
        description="You can turn this back on anytime."
        footer={
          <div className="flex flex-col gap-2.5">
            {vaultCount > 0 && (
              <Button block variant="danger" loading={busy} onClick={() => withdrawDocs(true)}>
                Withdraw and delete {ids(vaultCount)}
              </Button>
            )}
            <Button block variant="secondary" disabled={busy} onClick={() => withdrawDocs(false)}>
              {vaultCount > 0 ? "Withdraw, keep files locked" : "Withdraw"}
            </Button>
            <Button block variant="text" disabled={busy} onClick={() => setDocSheet(false)}>
              Keep it on
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-[15px] leading-6 text-ink-2">
          <div className="flex items-start gap-3 rounded-md bg-surface-2 p-3.5">
            <FileLock2 aria-hidden className="mt-0.5 size-5 shrink-0 text-ink-3" strokeWidth={1.8} />
            <p>
              {vaultCount > 0 ? (
                <>
                  You have <strong className="font-semibold text-ink">{ids(vaultCount)}</strong> in your Vault.
                </>
              ) : (
                "Your Vault is empty."
              )}
            </p>
          </div>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>We stop reading your results and files for matches and applications.</li>
            <li>You can’t add new documents or a CGPA until you turn it back on.</li>
            <li>Files you keep stay encrypted and locked. Only you can open or delete them.</li>
            <li>Applications you already submitted on official portals aren’t affected.</li>
          </ul>
        </div>
      </Sheet>
    </>
  );
}

function ids(n: number) {
  return `${n} file${n === 1 ? "" : "s"}`;
}
