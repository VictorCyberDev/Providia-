import type { Metadata } from "next";
import { SystemAdmin } from "@/components/admin/SystemAdmin";

export const metadata: Metadata = { title: "System" };

export default function AdminSystemPage() {
  return <SystemAdmin />;
}
