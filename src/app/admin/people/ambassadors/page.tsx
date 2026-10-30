import type { Metadata } from "next";
import { AmbassadorsAdmin } from "@/components/admin/GrowthPages2";

export const metadata: Metadata = { title: "Ambassadors" };

export default function Page() {
  return <AmbassadorsAdmin />;
}
