import type { Metadata } from "next";
import { Suspense } from "react";
import { ClientGate } from "@/components/auth/ClientGate";
import { Age } from "@/components/auth/screens/Age";

export const metadata: Metadata = { title: "When were you born?" };

export default function Page() {
  return (
    <Suspense>
      <ClientGate>
        <Age />
      </ClientGate>
    </Suspense>
  );
}
