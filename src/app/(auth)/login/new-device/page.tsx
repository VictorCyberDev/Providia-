import type { Metadata } from "next";
import { Suspense } from "react";
import { ClientGate } from "@/components/auth/ClientGate";
import { NewDevice } from "@/components/auth/screens/NewDevice";

export const metadata: Metadata = { title: "Check it’s you" };

export default function Page() {
  return (
    <Suspense>
      <ClientGate>
        <NewDevice />
      </ClientGate>
    </Suspense>
  );
}
