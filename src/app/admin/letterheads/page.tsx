import type { Metadata } from "next";
import { LetterheadsAdmin } from "@/components/admin/LetterheadsAdmin";

export const metadata: Metadata = { title: "Letterheads" };

export default function AdminLetterheadsPage() {
  return <LetterheadsAdmin />;
}
