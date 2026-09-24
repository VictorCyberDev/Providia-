import type { Metadata } from "next";
import { LettersList } from "@/components/letters/LettersList";

export const metadata: Metadata = { title: "Recommendation letters" };

export default function LettersPage() {
  return <LettersList />;
}
