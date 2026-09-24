import type { Metadata } from "next";
import { Suspense } from "react";
import { ClientGate } from "@/components/auth/ClientGate";
import { LinkAccount } from "@/components/auth/screens/LinkAccount";

export const metadata: Metadata = { title: "We found your account" };

export default function Page() {
  return (
    <Suspense>
      <ClientGate>
        <LinkAccount />
      </ClientGate>
    </Suspense>
  );
}
