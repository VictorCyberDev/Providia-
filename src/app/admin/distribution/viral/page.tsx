import type { Metadata } from "next";
import { ViralAdmin } from "@/components/admin/GrowthPages2";

export const metadata: Metadata = { title: "Viral assets" };

export default function Page() {
  return <ViralAdmin />;
}
