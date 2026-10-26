import type { Metadata } from "next";
import { SourcesConsole } from "@/components/admin/sources/SourcesConsole";

export const metadata: Metadata = { title: "Sources" };

export default function SourcesPage() {
  return <SourcesConsole />;
}
