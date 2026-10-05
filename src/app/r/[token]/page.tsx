import type { Metadata } from "next";
import { RefereeReview } from "@/components/letters/RefereeReview";

export const metadata: Metadata = { title: "Review a recommendation letter", robots: { index: false, follow: false } };

/** The referee's page: review, edit, ask for changes, or approve and download the letter. No account needed. */
export default async function RefereePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <RefereeReview token={token} />;
}
