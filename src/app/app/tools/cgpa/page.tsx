import type { Metadata } from "next";
import { Suspense } from "react";
import { CgpaTool } from "@/components/cgpa/CgpaTool";

export const metadata: Metadata = { title: "Add your result" };

export default function CgpaPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-xl" aria-busy="true" aria-label="Loading" />}>
      <CgpaTool />
    </Suspense>
  );
}
