import type { Metadata } from "next";
import { TooManyAttempts } from "@/components/system/TooManyAttempts";

export const metadata: Metadata = { title: "Let’s slow down a little" };

/** 17.8 — too many attempts. */
export default function TooManyAttemptsPage() {
  return <TooManyAttempts />;
}
