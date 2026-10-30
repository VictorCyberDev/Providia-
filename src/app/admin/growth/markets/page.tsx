import type { Metadata } from "next";
import { MarketsAdmin } from "@/components/admin/GrowthPages";

export const metadata: Metadata = { title: "Markets" };

export default function Page() {
  return <MarketsAdmin />;
}
