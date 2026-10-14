import type { Metadata } from "next";
import { ApplicationPassportView } from "@/components/passport/ApplicationPassportView";

export const metadata: Metadata = { title: "Application Passport" };

export default function ApplicationPassportPage() {
  return <ApplicationPassportView />;
}
