import type { Metadata } from "next";
import { ApplicationsEntry } from "@/components/workspace/ApplicationsEntry";

export const metadata: Metadata = { title: "Applications" };

export default function ApplicationsPage() {
  return <ApplicationsEntry />;
}
