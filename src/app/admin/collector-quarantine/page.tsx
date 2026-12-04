import type { Metadata } from "next";
import { CollectorQuarantineAdmin } from "@/components/admin/CollectorQuarantineAdmin";

export const metadata: Metadata = { title: "Editorial quarantine", robots: { index: false, follow: false } };

export default function QuarantinePage() {
  return <CollectorQuarantineAdmin />;
}
