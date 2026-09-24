import type { Metadata } from "next";
import { VaultDocDetail } from "@/components/vault/VaultDocDetail";

export const metadata: Metadata = { title: "Document" };

export default async function VaultDocPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <VaultDocDetail id={id} />;
}
