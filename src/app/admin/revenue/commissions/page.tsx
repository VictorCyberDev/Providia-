import type { Metadata } from "next";
import { CommissionsAdmin } from "@/components/admin/GrowthPages2";

export const metadata: Metadata = { title: "Commissions" };

export default function Page() {
  return <CommissionsAdmin />;
}
