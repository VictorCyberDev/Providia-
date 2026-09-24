import type { Metadata } from "next";
import { Suspense } from "react";
import { ClientGate } from "@/components/auth/ClientGate";
import { Verify } from "@/components/auth/screens/Verify";

export const metadata: Metadata = { title: "Check your email" };

export default function Page() {
  return (
    <Suspense>
      <ClientGate>
        <Verify />
      </ClientGate>
    </Suspense>
  );
}
