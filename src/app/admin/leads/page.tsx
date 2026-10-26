import type { Metadata } from "next";
import { LeadsAdmin } from "@/components/admin/LeadsAdmin";

export const metadata: Metadata = { title: "Leads" };

export default function AdminLeadsPage() {
  return <LeadsAdmin />;
}
