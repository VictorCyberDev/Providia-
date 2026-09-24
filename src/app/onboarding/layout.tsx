import type { Metadata } from "next";
import { AuthFrame } from "@/components/auth/AuthFrame";

export const metadata: Metadata = { title: "Build your profile", robots: { index: false, follow: false } };

export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return <AuthFrame>{children}</AuthFrame>;
}
