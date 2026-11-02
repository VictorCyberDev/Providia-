import type { Metadata } from "next";
import { GrowthTrackerPage } from "@/components/admin/GrowthTrackerPage";

export const metadata: Metadata = { title: "Growth Tracker" };

export default function Page() {
  return <GrowthTrackerPage />;
}
