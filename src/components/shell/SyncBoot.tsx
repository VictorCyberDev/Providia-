"use client";
import { useEffect } from "react";
import { startSync } from "@/lib/sync";

/** Starts the account sync once per page load (no-op when Supabase isn't configured). */
export function SyncBoot() {
  useEffect(() => {
    startSync();
  }, []);
  return null;
}
