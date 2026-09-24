"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { toast } from "@/components/ui/Toast";
import { getState, hashPassword, setState } from "@/lib/store";
import { services } from "@/services";
import { PasswordField } from "./Fields";
import { MIN_STRENGTH, passwordStrength } from "./validation";

/**
 * 2.10 — "Add a password?" for Google-only accounts. Optional, and never shown mid-flow (n10):
 * open it from Me › Security, or after a Google outage.
 *
 *   <AddPasswordSheet open={open} onClose={() => setOpen(false)} />
 */
export function AddPasswordSheet({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved?: () => void }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    const user = getState().user;
    if (!user) return;
    const s = passwordStrength(pw, [user.fullName, user.email.split("@")[0] ?? ""]);
    if (s.score < MIN_STRENGTH) {
      setErr(s.advice ?? "Try a longer password. 3–4 random words work well.");
      return;
    }
    setBusy(true);
    const hash = await hashPassword(pw);
    setState((x) => (x.user ? { ...x, user: { ...x.user, passwordHash: hash } } : x));
    const rec = await services.auth.account(user.email);
    await services.auth.saveAccount({
      email: user.email,
      fullName: user.fullName,
      method: rec?.method ?? user.method,
      passwordHash: hash,
      googleLinked: true,
      createdAt: rec?.createdAt ?? user.createdAt,
      staySignedIn: user.staySignedIn,
    });
    setBusy(false);
    setPw("");
    toast("Password saved. You can now log in with Google or your password.");
    onSaved?.();
    onClose();
  }

  const user = getState().user;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Add a password?"
      description="Optional. It lets you log in when Google isn’t available, like on a shared computer."
      footer={
        <div className="flex flex-col gap-2">
          <Button block loading={busy} onClick={() => void save()}>
            Save password
          </Button>
          <Button variant="text" block onClick={onClose}>
            Maybe later
          </Button>
        </div>
      }
    >
      <form
        className="pt-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <PasswordField
          label="New password"
          value={pw}
          onChange={(v) => {
            setPw(v);
            setErr(null);
          }}
          meter
          personal={user ? [user.fullName, user.email.split("@")[0] ?? ""] : []}
          error={err}
          data-autofocus
        />
      </form>
    </Sheet>
  );
}
