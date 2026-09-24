import type { Metadata } from "next";
import { CgpaTool } from "@/components/cgpa/CgpaTool";

export const metadata: Metadata = { title: "CGPA calculator" };

export default function CgpaPage() {
  return <CgpaTool />;
}
