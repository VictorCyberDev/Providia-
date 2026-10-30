import type { Metadata } from "next";
import { LifecycleAdmin } from "@/components/admin/GrowthPages2";

export const metadata: Metadata = { title: "Lifecycle" };

export default function Page() {
  return <LifecycleAdmin />;
}
