import type { Metadata } from "next";
import { RequirementBanner } from "@/components/context/RequirementBanner";
import { CvBuilder } from "@/components/coach/CvBuilder";

export const metadata: Metadata = { title: "CV builder" };

export default function CvPage() {
  return (
    <>
      <RequirementBanner type="cv" />
      <CvBuilder />
    </>
  );
}
