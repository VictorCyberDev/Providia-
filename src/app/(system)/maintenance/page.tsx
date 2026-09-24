import type { Metadata } from "next";
import { Wrench } from "lucide-react";
import { SystemPage } from "@/components/system/SystemPage";
import { MaintenanceActions } from "@/components/system/MaintenanceActions";

export const metadata: Metadata = { title: "Back soon" };

/** 17.7 — maintenance. AppShell sends signed-in users here while Admin → demo controls has maintenance on. */
export default function MaintenancePage() {
  return (
    <SystemPage
      icon={<Wrench strokeWidth={1.8} />}
      title="Back in about 20 minutes"
      body="We’re making Providia faster. No data is affected, and deadlines are unchanged."
      actions={<MaintenanceActions />}
    />
  );
}
