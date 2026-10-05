import type { Metadata } from "next";
import { Suspense } from "react";
import { InterviewPractice } from "@/components/coach/InterviewPractice";

export const metadata: Metadata = { title: "Interview practice" };

export default function InterviewPage() {
  return (
    <Suspense>
      <InterviewPractice />
    </Suspense>
  );
}
