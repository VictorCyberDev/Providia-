import type { Metadata } from "next";
import { CommissionsClosureAdmin } from "@/components/admin/CommissionsClosureAdmin";

export const metadata: Metadata = { title: "Commissions" };

export default function Page() {
  return <CommissionsClosureAdmin />;
}
