import type { Metadata } from "next";
import { RequirementBanner } from "@/components/context/RequirementBanner";
import { LettersList } from "@/components/letters/LettersList";

export const metadata: Metadata = { title: "Recommendation letters" };

export default function LettersPage() {
  return (
    <>
      <RequirementBanner type="recommendation" />
      <LettersList />
    </>
  );
}
