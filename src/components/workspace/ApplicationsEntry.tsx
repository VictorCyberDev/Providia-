"use client";
import { useFlag } from "@/lib/useFlag";
import { useStore, type State } from "@/lib/store";
import { ApplicationsHome } from "./ApplicationsHome";
import { FundingCommandCenter } from "./FundingCommandCenter";

const selUid = (s: State) => s.user?.id;

/** SMART_ACTIONS_V1 switch for /app/applications. Off = the existing list, untouched. */
export function ApplicationsEntry() {
  return useFlag("SMART_ACTIONS_V1") ? <ApplicationsHome /> : <FundingCommandCenter />;
}
