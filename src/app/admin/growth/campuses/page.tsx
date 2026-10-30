import type { Metadata } from "next";
import { CampusesAdmin } from "@/components/admin/GrowthPages2";

export const metadata: Metadata = { title: "Campuses" };

export default function Page() {
  return <CampusesAdmin />;
}
