"use client";
import { useEffect } from "react";
import { setInternalCached } from "@/lib/flags";
import { authHeader } from "@/lib/supabase/client";
import { useStore, type State } from "@/lib/store";

const selUid = (s: State) => s.user?.id;

/** Learns once per sign-in whether this is an internal (admin) account, so "internal" flags apply consistently everywhere. */
export function InternalProbe() {
  const uid = useStore(selUid);
  useEffect(() => {
    if (!uid) {
      setInternalCached(false);
      return;
    }
    let off = false;
    void authHeader().then((h) => {
      if (!h.Authorization) return;
      void fetch("/api/admin/me", { headers: h, cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((b: { admin?: boolean } | null) => !off && setInternalCached(Boolean(b?.admin)))
        .catch(() => undefined);
    });
    return () => {
      off = true;
    };
  }, [uid]);
  return null;
}
