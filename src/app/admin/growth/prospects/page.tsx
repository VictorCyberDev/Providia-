import type { Metadata } from "next";
import { ProspectsAdmin } from "@/components/admin/GrowthPages";

export const metadata: Metadata = { title: "Prospects" };

export default function Page() {
  return <ProspectsAdmin />;
}
