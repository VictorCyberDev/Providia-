import type { Metadata } from "next";
import { WeeklyAdmin } from "@/components/admin/GrowthPages2";

export const metadata: Metadata = { title: "Weekly review" };

export default function Page() {
  return <WeeklyAdmin />;
}
