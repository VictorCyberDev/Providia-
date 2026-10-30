import type { Metadata } from "next";
import { PlusSurfacesAdmin } from "@/components/admin/GrowthPages2";

export const metadata: Metadata = { title: "Plus surfaces" };

export default function Page() {
  return <PlusSurfacesAdmin />;
}
