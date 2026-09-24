import type { Metadata } from "next";
import { Suspense } from "react";
import { DemoTools } from "./DemoTools";

export const metadata: Metadata = { title: "Demo tools" };

export default function DemoPage() {
  return (
    <Suspense>
      <DemoTools />
    </Suspense>
  );
}
