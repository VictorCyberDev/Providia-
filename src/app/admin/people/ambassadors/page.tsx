import type { Metadata } from "next";
import { AmbassadorProgramAdmin } from "@/components/admin/AmbassadorProgramAdmin";

export const metadata: Metadata = { title: "Ambassador program" };

export default function Page() {
  return <AmbassadorProgramAdmin />;
}
