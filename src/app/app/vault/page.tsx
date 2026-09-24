import type { Metadata } from "next";
import { VaultList } from "@/components/vault/VaultList";

export const metadata: Metadata = { title: "Vault" };

export default async function VaultPage({ searchParams }: { searchParams: Promise<{ add?: string; app?: string }> }) {
  const { add, app } = await searchParams;
  return <VaultList addType={add ?? null} forApp={app ?? null} />;
}
