import type { Metadata } from "next";
import { CvBuilder } from "@/components/coach/CvBuilder";

export const metadata: Metadata = { title: "CV builder" };

export default function CvPage() {
  return <CvBuilder />;
}
