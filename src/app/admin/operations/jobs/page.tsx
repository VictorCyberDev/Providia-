import type { Metadata } from "next";
import { JobsAdmin } from "@/components/admin/GrowthPages";

export const metadata: Metadata = { title: "Jobs" };

export default function Page() {
  return <JobsAdmin />;
}
