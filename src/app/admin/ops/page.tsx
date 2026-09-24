import type { Metadata } from "next";
import { Ops } from "@/components/admin/Ops";

export const metadata: Metadata = { title: "Operations" };

export default function AdminOpsPage() {
  return <Ops />;
}
