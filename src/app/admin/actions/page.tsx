import type { Metadata } from "next";
import { ActionsAdmin } from "@/components/admin/GrowthPages";

export const metadata: Metadata = { title: "Action queue" };

export default function Page() {
  return <ActionsAdmin />;
}
