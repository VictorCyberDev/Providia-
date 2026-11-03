"use client";
import { flag } from "@/lib/flags";
import { useStore, type State } from "@/lib/store";
import { ApplicationsHome } from "./ApplicationsHome";
import { FundingCommandCenter } from "./FundingCommandCenter";

const selUid = (s: State) => s.user?.id;

/** SMART_ACTIONS_V1 switch for /app/applications. Off = the existing list, untouched. */
export function ApplicationsEntry() {
  return flag("SMART_ACTIONS_V1", { id: useStore(selUid) }) ? <ApplicationsHome /> : <FundingCommandCenter />;
}
