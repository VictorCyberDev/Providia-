"use client";
import { useSyncExternalStore } from "react";
import { flag, internalCached, subscribeInternal, type FlagName } from "@/lib/flags";
import { useStore, type State } from "@/lib/store";

const selUid = (s: State) => s.user?.id;

/** Flag for the signed-in account. Re-renders if the internal-account answer arrives after first paint. */
export function useFlag(name: FlagName): boolean {
  const uid = useStore(selUid);
  const internal = useSyncExternalStore(subscribeInternal, internalCached, () => false);
  return flag(name, { id: uid, internal });
}
