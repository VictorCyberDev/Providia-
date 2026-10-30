import type { Metadata } from "next";
import { CreatorsAdmin } from "@/components/admin/GrowthPages2";

export const metadata: Metadata = { title: "Creators" };

export default function Page() {
  return <CreatorsAdmin />;
}
