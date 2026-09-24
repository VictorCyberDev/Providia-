import type { Metadata } from "next";
import { DemoCrash } from "@/components/system/DemoCrash";

export const metadata: Metadata = { title: "Error page preview (demo)" };

export default function Demo500Page() {
  return <DemoCrash />;
}
