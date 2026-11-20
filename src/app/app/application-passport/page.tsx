import type { Metadata } from "next";
import { ApplicationPassportView } from "@/components/passport/ApplicationPassportView";

export const metadata: Metadata = {
  title: "Application Passport",
  description: "Review the reusable profile facts and documents available for your applications.",
};

export default function ApplicationPassportPage() {
  return <ApplicationPassportView />;
}
